import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { type InventoryBalanceDto, type InventoryMovementDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { Paginated } from '../../common/http/paginated';
import { PrismaService } from '../../database/prisma.service';
import { type ListBalancesDto, type ListMovementsDto } from './dto/inventory.dto';
import { InventoryAccessService } from './inventory-access.service';

@Injectable()
export class InventoryQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InventoryAccessService,
  ) {}

  async balances(ctx: TenantContext, q: ListBalancesDto): Promise<Paginated<InventoryBalanceDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    if (q.warehouseId) await this.access.warehouse(ctx, q.warehouseId);
    const accessible = await this.access.accessibleWarehouseIds(ctx);

    let lowStockIds: string[] | undefined;
    if (q.lowStock) {
      // Column-to-column comparison across tables: parameterized raw SQL, always tenant-filtered.
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT b.id FROM inventory_balances b
        JOIN product_variants v ON v.id = b.variant_id AND v.tenant_id = b.tenant_id
        WHERE b.tenant_id = ${ctx.tenantId}::uuid
          AND v.low_stock_threshold > 0
          AND (b.on_hand - b.reserved) <= v.low_stock_threshold`;
      lowStockIds = rows.map((r) => r.id);
    }

    const search = q.search?.trim();
    const where: Prisma.InventoryBalanceWhereInput = {
      tenantId: ctx.tenantId,
      warehouseId: q.warehouseId ?? (accessible ? { in: accessible } : undefined),
      variantId: q.variantId,
      id: lowStockIds ? { in: lowStockIds } : undefined,
      ...(search
        ? {
            variant: {
              OR: [
                { sku: { contains: search, mode: 'insensitive' } },
                { name: { contains: search, mode: 'insensitive' } },
                { product: { name: { contains: search, mode: 'insensitive' } } },
              ],
            },
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inventoryBalance.findMany({
        where,
        include: {
          warehouse: { select: { name: true } },
          variant: {
            select: {
              sku: true,
              name: true,
              lowStockThreshold: true,
              product: { select: { name: true } },
            },
          },
        },
        orderBy: [{ warehouseId: 'asc' }, { updatedAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
      this.prisma.inventoryBalance.count({ where }),
    ]);
    return new Paginated(
      rows.map((b) => {
        const available = b.onHand - b.reserved;
        return {
          warehouseId: b.warehouseId,
          warehouseName: b.warehouse.name,
          variantId: b.variantId,
          sku: b.variant.sku,
          productName: b.variant.product.name,
          variantName: b.variant.name,
          onHand: b.onHand,
          reserved: b.reserved,
          available,
          lowStockThreshold: b.variant.lowStockThreshold,
          isLowStock: b.variant.lowStockThreshold > 0 && available <= b.variant.lowStockThreshold,
        };
      }),
      page,
      pageSize,
      total,
    );
  }

  async movements(
    ctx: TenantContext,
    q: ListMovementsDto,
  ): Promise<Paginated<InventoryMovementDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    if (q.warehouseId) await this.access.warehouse(ctx, q.warehouseId);
    const accessible = await this.access.accessibleWarehouseIds(ctx);
    const where: Prisma.InventoryMovementWhereInput = {
      tenantId: ctx.tenantId,
      warehouseId: q.warehouseId ?? (accessible ? { in: accessible } : undefined),
      variantId: q.variantId,
      referenceType: q.referenceType,
      referenceId: q.referenceId,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);
    return new Paginated(
      rows.map((m) => ({
        id: m.id,
        warehouseId: m.warehouseId,
        variantId: m.variantId,
        type: m.type,
        quantity: m.quantity,
        balanceAfter: m.balanceAfter,
        referenceType: m.referenceType,
        referenceId: m.referenceId,
        note: m.note,
        actorId: m.actorId,
        createdAt: m.createdAt.toISOString(),
      })),
      page,
      pageSize,
      total,
    );
  }
}
