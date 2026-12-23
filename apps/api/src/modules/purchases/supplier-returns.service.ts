import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { type SupplierReturnDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { StockLedgerService } from '../inventory/stock-ledger.service';
import { type CreateSupplierReturnDto, type ListSupplierReturnsDto } from './dto/purchase.dto';
import { priceLines } from './purchase-amounts';
import { receiptInclude, type ReceiptRow, returnInclude, toReturnDto } from './purchase.mapper';

/**
 * Sends received goods back to the supplier at the cost they were received at. Returns do not
 * reopen the purchase order: replacements are ordered on a new one.
 */
@Injectable()
export class SupplierReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedgerService,
    private readonly access: InventoryAccessService,
    private readonly audit: AuditService,
  ) {}

  async create(
    ctx: TenantContext,
    goodsReceiptId: string,
    dto: CreateSupplierReturnDto,
  ): Promise<SupplierReturnDto> {
    return this.prisma.transaction(async (tx) => {
      const receipt = await this.lockReceipt(tx, ctx, goodsReceiptId);
      const receiptLines = new Map(receipt.items.map((i) => [i.variantId, i]));
      const returned = dto.items.map((item) => {
        const line = receiptLines.get(item.variantId);
        if (!line) {
          throw AppException.badRequest('Variant is not part of this goods receipt', [
            { variantId: item.variantId },
          ]);
        }
        const returnable = line.quantity - line.returnedQuantity;
        if (item.quantity > returnable) {
          throw AppException.badRequest('Returned quantity exceeds the quantity received', [
            { variantId: item.variantId, returnable, requested: item.quantity },
          ]);
        }
        return {
          goodsReceiptItemId: line.id,
          variantId: item.variantId,
          quantity: item.quantity,
          unitCost: line.unitCost.toFixed(),
          taxRate: line.taxRate.toFixed(),
        };
      });
      const { lines, totals } = priceLines(returned, receipt.currency);

      const number = await nextDocumentNumber(tx, ctx.tenantId, 'supplier_return', 'SRN');
      const { id } = await tx.supplierReturn.create({
        data: {
          tenantId: ctx.tenantId,
          number,
          goodsReceiptId: receipt.id,
          supplierId: receipt.supplierId,
          warehouseId: receipt.warehouseId,
          reason: dto.reason,
          currency: receipt.currency,
          ...totals,
          note: dto.note,
          createdById: ctx.userId,
        },
      });
      await tx.supplierReturnItem.createMany({
        data: lines.map((l) => ({ ...l, tenantId: ctx.tenantId, supplierReturnId: id })),
      });

      const sorted = StockLedgerService.sortKeys(
        lines.map((l) => ({ ...l, warehouseId: receipt.warehouseId })),
      );
      for (const item of sorted) {
        // The ledger rejects this if the goods were already sold, moved or reserved.
        await this.ledger.applyMovement(tx, {
          tenantId: ctx.tenantId,
          warehouseId: receipt.warehouseId,
          variantId: item.variantId,
          quantity: -item.quantity,
          type: 'PURCHASE_RETURN',
          referenceType: 'supplier_return',
          referenceId: id,
          note: `${number} / ${receipt.number}`,
          actorId: ctx.userId,
        });
        await tx.goodsReceiptItem.update({
          where: { id: item.goodsReceiptItemId },
          data: { returnedQuantity: { increment: item.quantity } },
        });
      }
      await this.audit.record(
        {
          action: 'supplier_return.created',
          entityType: 'supplier_return',
          entityId: id,
          metadata: {
            number,
            goodsReceiptId: receipt.id,
            reason: dto.reason,
            items: dto.items,
          },
        },
        tx,
      );
      return toReturnDto(
        await tx.supplierReturn.findUniqueOrThrow({ where: { id }, include: returnInclude }),
      );
    });
  }

  async get(ctx: TenantContext, id: string): Promise<SupplierReturnDto> {
    const row = await this.prisma.supplierReturn.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: returnInclude,
    });
    if (!row) throw AppException.notFound('Supplier return');
    await this.access.warehouse(ctx, row.warehouseId);
    return toReturnDto(row);
  }

  async list(ctx: TenantContext, q: ListSupplierReturnsDto): Promise<Paginated<SupplierReturnDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const where: Prisma.SupplierReturnWhereInput = {
      tenantId: ctx.tenantId,
      goodsReceiptId: q.goodsReceiptId,
      goodsReceipt: q.purchaseOrderId ? { purchaseOrderId: q.purchaseOrderId } : undefined,
      supplierId: q.supplierId,
      warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId),
      ...(q.search ? { number: { contains: q.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplierReturn.findMany({
        where,
        include: returnInclude,
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.supplierReturn.count({ where }),
    ]);
    return new Paginated(rows.map(toReturnDto), page, pageSize, total);
  }

  /** Row-locks the receipt so concurrent returns cannot send back more than was received. */
  private async lockReceipt(tx: Tx, ctx: TenantContext, id: string): Promise<ReceiptRow> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM goods_receipts WHERE id = ${id}::uuid AND tenant_id = ${ctx.tenantId}::uuid FOR UPDATE`;
    if (locked.length === 0) throw AppException.notFound('Goods receipt');
    const receipt = await tx.goodsReceipt.findUniqueOrThrow({
      where: { id },
      include: receiptInclude,
    });
    await this.access.warehouse(ctx, receipt.warehouseId, tx);
    return receipt;
  }
}
