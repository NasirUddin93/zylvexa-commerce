import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { type StorefrontTenantDto } from '@zylvexa/contracts';
import { normalizePagination, buildPaginationMeta } from '@zylvexa/shared-utils';
import { AppConfigService } from '../../config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { decimalToString } from '../../common/utils/serialize';
import { PrismaService } from '../../database/prisma.service';
import { CacheService } from '../../infrastructure/cache/cache.service';
import { PaymentAccountsService } from '../payments/payment-accounts.service';
import { OnlineStoreService } from './online-store.service';

const HOST_RE =
  /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/;

export interface StorefrontQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  category?: string;
}

/**
 * Public, read-only catalog for tenant storefronts. Exposes only ACTIVE products and never
 * internal fields (cost price, exact stock, tenant ids of other businesses).
 */
@Injectable()
export class StorefrontService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly config: AppConfigService,
    private readonly onlineStore: OnlineStoreService,
    private readonly paymentAccounts: PaymentAccountsService,
  ) {}

  /**
   * Resolves the tenant from the storefront host: `<slug>.<STOREFRONT_ROOT_DOMAIN>` or a
   * *verified* custom domain. Arbitrary hosts never resolve (prevents host-header abuse).
   */
  async resolveTenant(rawHost: string | undefined): Promise<StorefrontTenantDto> {
    const host = (rawHost ?? '').trim().toLowerCase().replace(/:\d+$/, '');
    if (!HOST_RE.test(host)) throw AppException.notFound('Store');

    return this.cache.getOrSet(`storefront:host:${host}`, 60, async () => {
      const root = this.config.get('STOREFRONT_ROOT_DOMAIN').toLowerCase();
      let tenant = null;
      if (host.endsWith(`.${root}`)) {
        const slug = host.slice(0, -(root.length + 1));
        if (SLUG_RE.test(slug)) tenant = await this.prisma.tenant.findUnique({ where: { slug } });
      } else {
        const domain = await this.prisma.tenantDomain.findFirst({
          where: { domain: host, verifiedAt: { not: null } },
          include: { tenant: true },
        });
        tenant = domain?.tenant ?? null;
      }
      if (!tenant || tenant.status !== 'ACTIVE') throw AppException.notFound('Store');
      return {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        currency: tenant.currency,
        acceptsOrders: OnlineStoreService.isOpen(await this.onlineStore.find(tenant.id)),
        onlinePayment: await this.paymentAccounts.publicInfo(tenant.id, tenant.currency),
      };
    });
  }

  async categories(host?: string) {
    const tenant = await this.resolveTenant(host);
    const version = await this.cache.namespaceVersion(tenant.id, 'catalog');
    return this.cache.getOrSet(
      CacheService.tenantKey(tenant.id, 'storefront', 'categories', version),
      60,
      async () => {
        const rows = await this.prisma.category.findMany({
          where: { tenantId: tenant.id },
          orderBy: { name: 'asc' },
        });
        return rows.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name, slug: c.slug }));
      },
    );
  }

  async products(host: string | undefined, q: StorefrontQuery) {
    const tenant = await this.resolveTenant(host);
    const { page, pageSize, skip, take } = normalizePagination(q.page, q.pageSize);
    const version = await this.cache.namespaceVersion(tenant.id, 'catalog');
    const key = CacheService.tenantKey(
      tenant.id,
      'storefront',
      'products',
      version,
      CacheService.hash({ ...q, page, pageSize }),
    );

    return this.cache.getOrSet(key, 30, async () => {
      const search = q.search?.trim().slice(0, 100);
      const where: Prisma.ProductWhereInput = {
        tenantId: tenant.id,
        status: 'ACTIVE',
        variants: { some: { isActive: true } },
        ...(q.category ? { category: { slug: q.category } } : {}),
        ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
      };
      const [rows, total] = await this.prisma.$transaction([
        this.prisma.product.findMany({
          where,
          include: this.include(),
          // Imported products share a creation time. The id keeps the order the same on every page.
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take,
        }),
        this.prisma.product.count({ where }),
      ]);
      const stock = await this.availability(
        tenant.id,
        rows.flatMap((p) => p.variants.map((v) => v.id)),
      );
      return {
        items: rows.map((p) => this.toPublic(p, stock)),
        meta: buildPaginationMeta(page, pageSize, total),
      };
    });
  }

  async product(host: string | undefined, slug: string) {
    const tenant = await this.resolveTenant(host);
    const version = await this.cache.namespaceVersion(tenant.id, 'catalog');
    return this.cache.getOrSet(
      CacheService.tenantKey(tenant.id, 'storefront', 'product', version, slug),
      30,
      async () => {
        const product = await this.prisma.product.findFirst({
          where: { tenantId: tenant.id, slug, status: 'ACTIVE' },
          include: this.include(),
        });
        if (!product) throw AppException.notFound('Product');
        const stock = await this.availability(
          tenant.id,
          product.variants.map((v) => v.id),
        );
        return this.toPublic(product, stock);
      },
    );
  }

  private include() {
    return {
      category: { select: { name: true, slug: true } },
      brand: { select: { name: true, slug: true } },
      variants: { where: { isActive: true }, orderBy: { createdAt: 'asc' as const } },
      images: { orderBy: { position: 'asc' as const } },
    };
  }

  /**
   * In-stock flag per variant (exact quantities are not exposed publicly). Once the online store
   * is set up only its warehouse counts, because no other warehouse can supply an order.
   */
  private async availability(
    tenantId: string,
    variantIds: string[],
  ): Promise<Map<string, boolean>> {
    if (variantIds.length === 0) return new Map();
    const store = await this.onlineStore.find(tenantId);
    const rows = await this.prisma.inventoryBalance.groupBy({
      by: ['variantId'],
      where: { tenantId, variantId: { in: variantIds }, warehouseId: store?.warehouseId },
      _sum: { onHand: true, reserved: true },
    });
    return new Map(
      rows.map((r) => [r.variantId, (r._sum.onHand ?? 0) - (r._sum.reserved ?? 0) > 0]),
    );
  }

  private toPublic(
    p: Prisma.ProductGetPayload<{ include: ReturnType<StorefrontService['include']> }>,
    stock: Map<string, boolean>,
  ) {
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      category: p.category,
      brand: p.brand,
      images: p.images.map((i) => ({ url: i.url, alt: i.alt })),
      variants: p.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        name: v.name,
        price: decimalToString(v.price),
        currency: v.currency,
        attributes: v.attributes as Record<string, string>,
        inStock: p.trackInventory ? (stock.get(v.id) ?? false) : true,
      })),
    };
  }
}
