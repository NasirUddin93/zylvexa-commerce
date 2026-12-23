import { Injectable } from '@nestjs/common';
import { type StockAdjustment, type StockAdjustmentItem } from '@prisma/client';
import { type StockAdjustmentDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { Paginated } from '../../common/http/paginated';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { type CreateAdjustmentDto, type ListAdjustmentsDto } from './dto/inventory.dto';
import { InventoryAccessService } from './inventory-access.service';
import { StockLedgerService } from './stock-ledger.service';

function toDto(a: StockAdjustment & { items: StockAdjustmentItem[] }): StockAdjustmentDto {
  return {
    id: a.id,
    warehouseId: a.warehouseId,
    reason: a.reason,
    note: a.note,
    items: a.items.map((i) => ({ variantId: i.variantId, quantityDelta: i.quantityDelta })),
    createdAt: a.createdAt.toISOString(),
  };
}

@Injectable()
export class AdjustmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedgerService,
    private readonly access: InventoryAccessService,
    private readonly audit: AuditService,
  ) {}

  async create(ctx: TenantContext, dto: CreateAdjustmentDto): Promise<StockAdjustmentDto> {
    await this.access.warehouse(ctx, dto.warehouseId);
    await this.access.stockVariants(
      ctx,
      dto.items.map((i) => i.variantId),
    );

    return this.prisma.transaction(async (tx) => {
      const adjustment = await tx.stockAdjustment.create({
        data: {
          tenantId: ctx.tenantId,
          warehouseId: dto.warehouseId,
          reason: dto.reason,
          note: dto.note,
          createdById: ctx.userId,
          items: {
            create: dto.items.map((i) => ({
              variantId: i.variantId,
              quantityDelta: i.quantityDelta,
            })),
          },
        },
        include: { items: true },
      });

      const lines = StockLedgerService.sortKeys(
        dto.items.map((i) => ({ ...i, warehouseId: dto.warehouseId })),
      );
      for (const line of lines) {
        await this.ledger.applyMovement(tx, {
          tenantId: ctx.tenantId,
          warehouseId: dto.warehouseId,
          variantId: line.variantId,
          quantity: line.quantityDelta,
          type: line.quantityDelta > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
          referenceType: 'stock_adjustment',
          referenceId: adjustment.id,
          note: dto.reason,
          actorId: ctx.userId,
        });
      }
      await this.audit.record(
        {
          action: 'inventory.adjusted',
          entityType: 'stock_adjustment',
          entityId: adjustment.id,
          metadata: { reason: dto.reason, items: dto.items },
        },
        tx,
      );
      return toDto(adjustment);
    });
  }

  async list(ctx: TenantContext, q: ListAdjustmentsDto): Promise<Paginated<StockAdjustmentDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const accessible = await this.access.accessibleWarehouseIds(ctx);
    if (q.warehouseId) await this.access.warehouse(ctx, q.warehouseId);
    const where = {
      tenantId: ctx.tenantId,
      warehouseId: q.warehouseId ?? (accessible ? { in: accessible } : undefined),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockAdjustment.findMany({
        where,
        include: { items: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
      this.prisma.stockAdjustment.count({ where }),
    ]);
    return new Paginated(rows.map(toDto), page, pageSize, total);
  }
}
