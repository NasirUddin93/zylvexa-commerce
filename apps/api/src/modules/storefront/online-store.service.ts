import { HttpStatus, Injectable } from '@nestjs/common';
import { type OnlineStoreSettings, type Prisma } from '@prisma/client';
import { type OnlineStoreSettingsDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { assertMoney } from '../../common/utils/money';
import { decimalToString } from '../../common/utils/serialize';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { CacheService } from '../../infrastructure/cache/cache.service';
import { AuditService } from '../audit-logs/audit.service';
import { WarehousesService } from '../warehouses/warehouses.service';
import { type UpdateOnlineStoreDto } from './dto/online-store.dto';

const storeInclude = {
  warehouse: { select: { isActive: true } },
} satisfies Prisma.OnlineStoreSettingsInclude;

export type OnlineStore = Prisma.OnlineStoreSettingsGetPayload<{ include: typeof storeInclude }>;

function toDto(s: OnlineStoreSettings): OnlineStoreSettingsDto {
  return {
    acceptsOrders: s.acceptsOrders,
    warehouseId: s.warehouseId,
    currency: s.currency,
    deliveryFee: decimalToString(s.deliveryFee),
  };
}

/**
 * How a tenant sells online. Taking orders is opt-in: a business that only uses the POS has a
 * public catalog, but nobody can reserve its stock from the internet.
 */
@Injectable()
export class OnlineStoreService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly warehouses: WarehousesService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
  ) {}

  static isOpen(store: OnlineStore | null): store is OnlineStore {
    return !!store && store.acceptsOrders && store.warehouse.isActive;
  }

  /** Settings of a tenant, or null when the online store was never set up. */
  find(tenantId: string, client: Tx | PrismaService = this.prisma): Promise<OnlineStore | null> {
    return client.onlineStoreSettings.findUnique({ where: { tenantId }, include: storeInclude });
  }

  /** Settings for a checkout; refuses it when the store does not take orders. */
  async requireOpen(tx: Tx, tenantId: string): Promise<OnlineStore> {
    const store = await this.find(tenantId, tx);
    if (!OnlineStoreService.isOpen(store)) {
      throw new AppException(
        'STORE_NOT_ACCEPTING_ORDERS',
        'This store does not take online orders at the moment',
        HttpStatus.CONFLICT,
      );
    }
    return store;
  }

  async get(ctx: TenantContext): Promise<OnlineStoreSettingsDto> {
    const store = await this.find(ctx.tenantId);
    if (store) return toDto(store);
    return {
      acceptsOrders: false,
      warehouseId: null,
      currency: await this.tenantCurrency(this.prisma, ctx.tenantId),
      deliveryFee: '0',
    };
  }

  async update(ctx: TenantContext, dto: UpdateOnlineStoreDto): Promise<OnlineStoreSettingsDto> {
    const settings = await this.prisma.transaction(async (tx) => {
      const warehouse = await this.warehouses.getAccessible(ctx, dto.warehouseId, tx);
      if (!warehouse.isActive) throw AppException.badRequest('Warehouse is inactive');
      const currency = await this.tenantCurrency(tx, ctx.tenantId);
      const data = {
        acceptsOrders: dto.acceptsOrders,
        warehouseId: dto.warehouseId,
        currency,
        deliveryFee: assertMoney(dto.deliveryFee, currency),
      };
      const saved = await tx.onlineStoreSettings.upsert({
        where: { tenantId: ctx.tenantId },
        create: { ...data, tenantId: ctx.tenantId },
        update: data,
      });
      await this.audit.record(
        {
          action: 'online_store.updated',
          entityType: 'online_store',
          entityId: ctx.tenantId,
          metadata: data,
        },
        tx,
      );
      return saved;
    });
    // The in-stock flags of cached products depend on the warehouse.
    await this.cache.invalidateNamespace(ctx.tenantId, 'catalog');
    return toDto(settings);
  }

  private async tenantCurrency(client: Tx | PrismaService, tenantId: string): Promise<string> {
    const tenant = await client.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { currency: true },
    });
    return tenant.currency;
  }
}
