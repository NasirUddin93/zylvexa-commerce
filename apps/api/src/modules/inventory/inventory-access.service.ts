import { Injectable } from '@nestjs/common';
import { type TenantContext, branchScope } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { ProductsService } from '../catalog/products.service';
import { WarehousesService } from '../warehouses/warehouses.service';

/** Shared tenant/branch/variant validation for inventory operations. */
@Injectable()
export class InventoryAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly warehouses: WarehousesService,
    private readonly products: ProductsService,
  ) {}

  warehouse(ctx: TenantContext, warehouseId: string, client?: Tx) {
    return this.warehouses.getAccessible(ctx, warehouseId, client);
  }

  /** Variants must belong to the tenant and be stock-tracked. */
  async stockVariants(ctx: TenantContext, variantIds: string[], client?: Tx) {
    if (new Set(variantIds).size !== variantIds.length) {
      throw AppException.badRequest('Each variant may appear only once per request');
    }
    const variants = await this.products.assertVariants(ctx.tenantId, variantIds, client);
    const untracked = variants.filter((v) => !v.product.trackInventory);
    if (untracked.length > 0) {
      throw AppException.badRequest(
        'Inventory is not tracked for some products',
        untracked.map((v) => ({ variantId: v.id })),
      );
    }
    return variants;
  }

  /** Ids of warehouses the member may see; undefined means all of the tenant's warehouses. */
  async accessibleWarehouseIds(ctx: TenantContext): Promise<string[] | undefined> {
    const scope = branchScope(ctx);
    if (!scope) return undefined;
    const rows = await this.prisma.warehouse.findMany({
      where: { tenantId: ctx.tenantId, branchId: scope },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  /** `where.warehouseId` for lists: the requested warehouse (access-checked) or all visible ones. */
  async warehouseFilter(ctx: TenantContext, warehouseId?: string) {
    if (warehouseId) return (await this.warehouse(ctx, warehouseId)).id;
    const accessible = await this.accessibleWarehouseIds(ctx);
    return accessible && { in: accessible };
  }
}
