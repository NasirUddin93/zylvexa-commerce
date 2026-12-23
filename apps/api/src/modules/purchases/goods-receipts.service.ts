import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { type GoodsReceiptDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { StockLedgerService } from '../inventory/stock-ledger.service';
import { type ListReceiptsDto, type ReceiveGoodsDto } from './dto/purchase.dto';
import { priceLines } from './purchase-amounts';
import { assertOrderTransition, orderStatusAfterReceipt } from './purchase-order-state';
import { PurchaseOrdersService } from './purchase-orders.service';
import { toReceiptDto, receiptInclude } from './purchase.mapper';

/**
 * Goods receiving. The receipt, the stock ledger entries and the order's received quantities
 * commit in one transaction while the order row is locked.
 */
@Injectable()
export class GoodsReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: PurchaseOrdersService,
    private readonly ledger: StockLedgerService,
    private readonly access: InventoryAccessService,
    private readonly audit: AuditService,
  ) {}

  async receive(
    ctx: TenantContext,
    purchaseOrderId: string,
    dto: ReceiveGoodsDto,
  ): Promise<GoodsReceiptDto> {
    return this.prisma.transaction(async (tx) => {
      const order = await this.orders.lock(tx, ctx, purchaseOrderId);
      assertOrderTransition(order.status, 'PARTIALLY_RECEIVED');

      const orderLines = new Map(order.items.map((i) => [i.variantId, { ...i }]));
      const received = dto.items.map((item) => {
        const line = orderLines.get(item.variantId);
        if (!line) {
          throw AppException.badRequest('Variant is not part of this purchase order', [
            { variantId: item.variantId },
          ]);
        }
        const remaining = line.quantity - line.receivedQuantity;
        if (item.quantity > remaining) {
          throw AppException.badRequest('Received quantity exceeds the quantity still on order', [
            { variantId: item.variantId, remaining, received: item.quantity },
          ]);
        }
        line.receivedQuantity += item.quantity;
        return {
          variantId: item.variantId,
          quantity: item.quantity,
          unitCost: line.unitCost.toFixed(),
          taxRate: line.taxRate.toFixed(),
        };
      });
      const { lines, totals } = priceLines(received, order.currency);

      const number = await nextDocumentNumber(tx, ctx.tenantId, 'goods_receipt', 'GRN');
      const { id } = await tx.goodsReceipt.create({
        data: {
          tenantId: ctx.tenantId,
          number,
          purchaseOrderId: order.id,
          supplierId: order.supplierId,
          warehouseId: order.warehouseId,
          supplierReference: dto.supplierReference,
          currency: order.currency,
          ...totals,
          note: dto.note,
          receivedById: ctx.userId,
        },
      });
      await tx.goodsReceiptItem.createMany({
        data: lines.map((l) => ({ ...l, tenantId: ctx.tenantId, goodsReceiptId: id })),
      });

      const sorted = StockLedgerService.sortKeys(
        lines.map((l) => ({ ...l, warehouseId: order.warehouseId })),
      );
      for (const item of sorted) {
        await this.ledger.applyMovement(tx, {
          tenantId: ctx.tenantId,
          warehouseId: order.warehouseId,
          variantId: item.variantId,
          quantity: item.quantity,
          type: 'RECEIPT',
          referenceType: 'goods_receipt',
          referenceId: id,
          note: `${number} / ${order.number}`,
          actorId: ctx.userId,
        });
        const line = orderLines.get(item.variantId)!;
        await tx.purchaseOrderItem.update({
          where: { id: line.id },
          data: { receivedQuantity: line.receivedQuantity },
        });
      }

      const status = orderStatusAfterReceipt([...orderLines.values()]);
      await tx.purchaseOrder.update({
        where: { id: order.id },
        data: { status, completedAt: status === 'RECEIVED' ? new Date() : null },
      });
      await this.audit.record(
        {
          action: 'goods_receipt.created',
          entityType: 'goods_receipt',
          entityId: id,
          metadata: { number, purchaseOrderId: order.id, orderStatus: status, items: dto.items },
        },
        tx,
      );
      return toReceiptDto(
        await tx.goodsReceipt.findUniqueOrThrow({ where: { id }, include: receiptInclude }),
      );
    });
  }

  async get(ctx: TenantContext, id: string): Promise<GoodsReceiptDto> {
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: receiptInclude,
    });
    if (!receipt) throw AppException.notFound('Goods receipt');
    await this.access.warehouse(ctx, receipt.warehouseId);
    return toReceiptDto(receipt);
  }

  async list(ctx: TenantContext, q: ListReceiptsDto): Promise<Paginated<GoodsReceiptDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const where: Prisma.GoodsReceiptWhereInput = {
      tenantId: ctx.tenantId,
      purchaseOrderId: q.purchaseOrderId,
      supplierId: q.supplierId,
      warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId),
      ...(q.search
        ? {
            OR: [
              { number: { contains: q.search, mode: 'insensitive' } },
              { supplierReference: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.goodsReceipt.findMany({
        where,
        include: receiptInclude,
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.goodsReceipt.count({ where }),
    ]);
    return new Paginated(rows.map(toReceiptDto), page, pageSize, total);
  }
}
