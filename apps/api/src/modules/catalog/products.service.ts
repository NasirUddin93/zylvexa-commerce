import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type ProductDto, type VariantDto } from '@zylvexa/contracts';
import { slugify } from '@zylvexa/shared-utils';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { CacheService } from '../../infrastructure/cache/cache.service';
import { AuditService } from '../audit-logs/audit.service';
import { productInclude, toProductDto, toVariantDto } from './catalog.mapper';
import {
  type CreateProductDto,
  type ImageInputDto,
  type ListProductsDto,
  type UpdateProductDto,
  type UpdateVariantDto,
  type VariantInputDto,
} from './dto/catalog.dto';
import { EntitlementsService } from '../subscriptions/entitlements.service';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async list(ctx: TenantContext, q: ListProductsDto): Promise<Paginated<ProductDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const search = q.search?.trim();
    const { tenantId } = ctx;
    const where: Prisma.ProductWhereInput = {
      tenantId,
      status: q.status ?? { not: 'ARCHIVED' },
      categoryId: q.categoryId,
      brandId: q.brandId,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              // Without the tenant here too, PostgreSQL reads the variants of all businesses.
              { variants: { some: { tenantId, sku: { contains: search.toUpperCase() } } } },
              { variants: { some: { tenantId, barcode: search } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: [{ [q.sortBy ?? 'createdAt']: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.product.count({ where }),
    ]);
    return new Paginated(
      rows.map((p) => toProductDto(ctx, p)),
      page,
      pageSize,
      total,
    );
  }

  async get(ctx: TenantContext, id: string): Promise<ProductDto> {
    const product = await this.prisma.product.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: productInclude,
    });
    if (!product) throw AppException.notFound('Product');
    return toProductDto(ctx, product);
  }

  async create(ctx: TenantContext, dto: CreateProductDto): Promise<ProductDto> {
    await this.assertRefs(ctx, dto.categoryId, dto.brandId);
    const currency = await this.tenantCurrency(ctx);
    const slug = dto.slug ?? (await this.uniqueSlug(ctx, dto.name));

    const product = await this.prisma.transaction(async (tx) => {
      await this.entitlements.assertRoom(tx, ctx.tenantId, 'products');
      const created = await tx.product.create({
        data: {
          tenantId: ctx.tenantId,
          name: dto.name,
          slug,
          description: dto.description,
          status: dto.status ?? 'DRAFT',
          categoryId: dto.categoryId ?? null,
          brandId: dto.brandId ?? null,
          taxRate: dto.taxRate ?? '0',
          trackInventory: dto.trackInventory ?? true,
        },
      });
      await tx.productVariant.createMany({
        data: dto.variants.map((v) => this.variantData(ctx.tenantId, created.id, currency, v)),
      });
      if (dto.images?.length) {
        await tx.productImage.createMany({
          data: dto.images.map((img, i) => ({
            tenantId: ctx.tenantId,
            productId: created.id,
            url: img.url,
            alt: img.alt,
            position: img.position ?? i,
          })),
        });
      }
      await this.audit.record(
        {
          action: 'product.created',
          entityType: 'product',
          entityId: created.id,
          metadata: { name: dto.name, skus: dto.variants.map((v) => v.sku) },
        },
        tx,
      );
      return tx.product.findUniqueOrThrow({ where: { id: created.id }, include: productInclude });
    });
    await this.cache.invalidateNamespace(ctx.tenantId, 'catalog');
    return toProductDto(ctx, product);
  }

  async update(ctx: TenantContext, id: string, dto: UpdateProductDto): Promise<ProductDto> {
    const before = await this.get(ctx, id);
    await this.assertRefs(ctx, dto.categoryId, dto.brandId);
    const product = await this.prisma.transaction(async (tx) => {
      if (before.status === 'ARCHIVED' && dto.status && dto.status !== 'ARCHIVED') {
        await this.entitlements.assertRoom(tx, ctx.tenantId, 'products');
      }
      const updated = await tx.product.update({
        where: { id },
        data: {
          name: dto.name,
          slug: dto.slug,
          description: dto.description,
          status: dto.status,
          categoryId: dto.categoryId,
          brandId: dto.brandId,
          taxRate: dto.taxRate,
          trackInventory: dto.trackInventory,
        },
        include: productInclude,
      });
      await this.audit.record(
        {
          action: 'product.updated',
          entityType: 'product',
          entityId: id,
          metadata: { changes: diff(before, dto) },
        },
        tx,
      );
      return updated;
    });
    await this.cache.invalidateNamespace(ctx.tenantId, 'catalog');
    return toProductDto(ctx, product);
  }

  /** Products are archived, never hard-deleted, to preserve order and inventory history. */
  async archive(ctx: TenantContext, id: string): Promise<void> {
    await this.get(ctx, id);
    await this.prisma.transaction(async (tx) => {
      await tx.product.update({ where: { id }, data: { status: 'ARCHIVED' } });
      await tx.productVariant.updateMany({
        where: { tenantId: ctx.tenantId, productId: id },
        data: { isActive: false },
      });
      await this.audit.record(
        { action: 'product.archived', entityType: 'product', entityId: id },
        tx,
      );
    });
    await this.cache.invalidateNamespace(ctx.tenantId, 'catalog');
  }

  async addVariant(
    ctx: TenantContext,
    productId: string,
    dto: VariantInputDto,
  ): Promise<VariantDto> {
    await this.get(ctx, productId);
    const currency = await this.tenantCurrency(ctx);
    const variant = await this.prisma.transaction(async (tx) => {
      const created = await tx.productVariant.create({
        data: this.variantData(ctx.tenantId, productId, currency, dto),
      });
      await this.audit.record(
        {
          action: 'product.variant_created',
          entityType: 'product_variant',
          entityId: created.id,
          metadata: { sku: dto.sku },
        },
        tx,
      );
      return created;
    });
    await this.cache.invalidateNamespace(ctx.tenantId, 'catalog');
    return toVariantDto(ctx, variant);
  }

  async updateVariant(
    ctx: TenantContext,
    productId: string,
    variantId: string,
    dto: UpdateVariantDto,
  ): Promise<VariantDto> {
    const existing = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId, tenantId: ctx.tenantId },
    });
    if (!existing) throw AppException.notFound('Variant');
    const variant = await this.prisma.transaction(async (tx) => {
      const updated = await tx.productVariant.update({
        where: { id: variantId },
        data: {
          sku: dto.sku,
          barcode: dto.barcode,
          name: dto.name,
          price: dto.price,
          costPrice: dto.costPrice,
          lowStockThreshold: dto.lowStockThreshold,
          attributes: dto.attributes as Prisma.InputJsonValue | undefined,
          isActive: dto.isActive,
        },
      });
      // Price changes are business-relevant: keep before/after in the audit trail.
      await this.audit.record(
        {
          action: 'product.variant_updated',
          entityType: 'product_variant',
          entityId: variantId,
          metadata: {
            sku: updated.sku,
            ...(dto.price ? { price: { from: existing.price.toFixed(), to: dto.price } } : {}),
            ...(dto.costPrice
              ? { costPrice: { from: existing.costPrice.toFixed(), to: dto.costPrice } }
              : {}),
          },
        },
        tx,
      );
      return updated;
    });
    await this.cache.invalidateNamespace(ctx.tenantId, 'catalog');
    return toVariantDto(ctx, variant);
  }

  async addImage(ctx: TenantContext, productId: string, dto: ImageInputDto) {
    await this.get(ctx, productId);
    const image = await this.prisma.productImage.create({
      data: {
        tenantId: ctx.tenantId,
        productId,
        url: dto.url,
        alt: dto.alt,
        position: dto.position ?? 0,
      },
    });
    await this.audit.record({
      action: 'product.image_added',
      entityType: 'product',
      entityId: productId,
    });
    await this.cache.invalidateNamespace(ctx.tenantId, 'catalog');
    return { id: image.id, url: image.url, alt: image.alt, position: image.position };
  }

  async removeImage(ctx: TenantContext, productId: string, imageId: string): Promise<void> {
    const result = await this.prisma.productImage.deleteMany({
      where: { id: imageId, productId, tenantId: ctx.tenantId },
    });
    if (result.count === 0) throw AppException.notFound('Image');
    await this.audit.record({
      action: 'product.image_removed',
      entityType: 'product',
      entityId: productId,
    });
    await this.cache.invalidateNamespace(ctx.tenantId, 'catalog');
  }

  /** Barcode/SKU lookup for POS scanning. */
  async lookup(ctx: TenantContext, code: string) {
    const variant = await this.prisma.productVariant.findFirst({
      where: {
        tenantId: ctx.tenantId,
        isActive: true,
        OR: [{ barcode: code }, { sku: code.toUpperCase() }],
      },
      include: { product: { select: { id: true, name: true, status: true, taxRate: true } } },
    });
    if (!variant || variant.product.status !== 'ACTIVE') throw AppException.notFound('Product');
    return {
      ...toVariantDto(ctx, variant),
      productName: variant.product.name,
      taxRate: variant.product.taxRate.toFixed(),
    };
  }

  /** Loads variants of the current tenant (used by inventory). Throws if any is missing. */
  async assertVariants(
    tenantId: string,
    variantIds: string[],
    client: Tx | PrismaService = this.prisma,
  ) {
    const unique = [...new Set(variantIds)];
    const variants = await client.productVariant.findMany({
      where: { tenantId, id: { in: unique } },
      include: { product: { select: { trackInventory: true } } },
    });
    if (variants.length !== unique.length) throw AppException.notFound('Product variant');
    return variants;
  }

  private variantData(tenantId: string, productId: string, currency: string, v: VariantInputDto) {
    return {
      tenantId,
      productId,
      sku: v.sku,
      barcode: v.barcode ?? null,
      name: v.name,
      price: v.price,
      costPrice: v.costPrice ?? '0',
      currency, // always the tenant currency: never trusted from the client
      lowStockThreshold: v.lowStockThreshold ?? 0,
      attributes: (v.attributes ?? {}) as Prisma.InputJsonValue,
      isActive: v.isActive ?? true,
    };
  }

  private async tenantCurrency(ctx: TenantContext): Promise<string> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: ctx.tenantId },
      select: { currency: true },
    });
    return tenant.currency;
  }

  private async assertRefs(
    ctx: TenantContext,
    categoryId?: string | null,
    brandId?: string | null,
  ) {
    if (
      categoryId &&
      !(await this.prisma.category.findFirst({ where: { id: categoryId, tenantId: ctx.tenantId } }))
    ) {
      throw AppException.notFound('Category');
    }
    if (
      brandId &&
      !(await this.prisma.brand.findFirst({ where: { id: brandId, tenantId: ctx.tenantId } }))
    ) {
      throw AppException.notFound('Brand');
    }
  }

  private async uniqueSlug(ctx: TenantContext, name: string): Promise<string> {
    const base = slugify(name, 200) || 'product';
    for (let i = 0; i < 20; i++) {
      const candidate = i === 0 ? base : `${base}-${i + 1}`;
      if (
        !(await this.prisma.product.findFirst({
          where: { tenantId: ctx.tenantId, slug: candidate },
          select: { id: true },
        }))
      ) {
        return candidate;
      }
    }
    return `${base}-${Date.now().toString(36)}`;
  }
}

function diff(before: ProductDto, dto: UpdateProductDto): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(dto)) {
    if (value === undefined) continue;
    const prev = (before as unknown as Record<string, unknown>)[key];
    if (prev !== value) changes[key] = { from: prev ?? null, to: value };
  }
  return changes;
}
