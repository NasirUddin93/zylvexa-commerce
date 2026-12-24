import { Injectable } from '@nestjs/common';
import { type PosSaleDto } from '@zylvexa/contracts';
import { addDecimal, compareDecimal, returnedAmounts, roundMoney } from '@zylvexa/shared-utils';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { StockLedgerService } from '../inventory/stock-ledger.service';
import { type CreatePosReturnDto } from './dto/pos.dto';
import { PosSalesService } from './pos-sales.service';
import { PosSessionsService } from './pos-sessions.service';
import { returnedQuantity, type SaleRow, toSaleDto } from './pos.mapper';

/**
 * Goods that come back to the counter. The return, the money out of the drawer and the stock commit
 * in one transaction. Staff inspect the goods first: only what they say goes back into stock.
 */
@Injectable()
export class PosReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: PosSessionsService,
    private readonly sales: PosSalesService,
    private readonly ledger: StockLedgerService,
    private readonly audit: AuditService,
  ) {}

  async create(ctx: TenantContext, saleId: string, dto: CreatePosReturnDto): Promise<PosSaleDto> {
    const { tenantId, userId } = ctx;
    return this.prisma.transaction(async (tx) => {
      const session = await this.sessions.lockOpen(tx, ctx, dto.sessionId);
      // Two returns of the same sale must not cover the same goods.
      await tx.$queryRaw`
        SELECT id FROM pos_sales WHERE id = ${saleId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
      const sale = await this.sales.find(ctx, saleId, tx);
      const { currency } = sale;
      if (session.currency !== currency) {
        throw AppException.conflict(`Open a session in ${currency} to refund this sale`);
      }

      const lines = this.price(sale, dto);
      const sum = (key: 'netTotal' | 'taxTotal' | 'total') =>
        roundMoney(
          lines.reduce((acc, l) => addDecimal(acc, l[key]), '0'),
          currency,
        );
      const totals = { netTotal: sum('netTotal'), taxTotal: sum('taxTotal'), total: sum('total') };
      if (compareDecimal(totals.total, dto.expectedTotal) !== 0) {
        throw AppException.conflict(
          'The amount to give back has changed. Review it and try again',
          [{ expectedTotal: dto.expectedTotal, total: totals.total }],
        );
      }
      if (dto.refundMethod === 'CASH') await this.sessions.requireCash(tx, session, totals.total);

      const { warehouseId } = session;
      const { name: createdByName } = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const number = await nextDocumentNumber(
        tx,
        tenantId,
        `pos_return:${session.terminalId}`,
        `${session.terminal.code}-R`,
      );
      const { id } = await tx.posReturn.create({
        data: {
          tenantId,
          number,
          saleId,
          sessionId: session.id,
          warehouseId,
          currency,
          reason: dto.reason,
          note: dto.note,
          ...totals,
          refundMethod: dto.refundMethod,
          refundReference: dto.refundReference,
          createdById: userId,
          createdByName,
        },
      });
      await tx.posReturnItem.createMany({
        data: lines.map((l) => ({
          tenantId,
          returnId: id,
          saleItemId: l.saleItemId,
          restockedQuantity: l.restock,
          discardedQuantity: l.discard,
          netTotal: l.netTotal,
          taxTotal: l.taxTotal,
        })),
      });
      await this.restock(tx, ctx, lines, { id, warehouseId, note: `${number} of ${sale.number}` });
      await this.audit.record(
        {
          action: 'pos_sale.returned',
          entityType: 'pos_sale',
          entityId: saleId,
          metadata: {
            number: sale.number,
            returnNumber: number,
            sessionId: session.id,
            reason: dto.reason,
            refundMethod: dto.refundMethod,
            currency,
            total: totals.total,
            items: lines.map(({ variantId, restock, discard }) => ({
              variantId,
              restock,
              discard,
            })),
          },
        },
        tx,
      );
      return toSaleDto(await this.sales.find(ctx, saleId, tx));
    });
  }

  /** What the customer paid for the goods, with their discount and tax. */
  private price(sale: SaleRow, dto: CreatePosReturnDto) {
    return dto.items.map(({ variantId, restock, discard }) => {
      const quantity = restock + discard;
      if (quantity === 0) {
        throw AppException.badRequest('Leave out the products that do not come back');
      }
      const line = sale.items.find((i) => i.variantId === variantId);
      const returned = line ? returnedQuantity(sale, line.id) : 0;
      const returnable = line ? line.quantity - returned : 0;
      if (!line || quantity > returnable) {
        throw AppException.conflict('That is more than can still be returned of this sale', [
          { variantId, returnable },
        ]);
      }
      const sold = {
        quantity: line.quantity,
        subtotal: line.subtotal.toFixed(),
        discountTotal: line.discountTotal.toFixed(),
        taxTotal: line.taxTotal.toFixed(),
      };
      return {
        saleItemId: line.id,
        variantId,
        restock,
        discard,
        ...returnedAmounts(sold, returned, quantity, sale.currency),
      };
    });
  }

  private async restock(
    tx: Tx,
    { tenantId, userId }: TenantContext,
    lines: { variantId: string; restock: number }[],
    to: { id: string; warehouseId: string; note: string },
  ): Promise<void> {
    const tracked = await tx.productVariant.findMany({
      where: {
        tenantId,
        id: { in: lines.filter((l) => l.restock > 0).map((l) => l.variantId) },
        product: { trackInventory: true },
      },
      select: { id: true },
    });
    const hasStock = new Set(tracked.map((v) => v.id));
    const stocked = lines
      .filter((l) => hasStock.has(l.variantId))
      .map((l) => ({ ...l, warehouseId: to.warehouseId }));
    for (const line of StockLedgerService.sortKeys(stocked)) {
      await this.ledger.applyMovement(tx, {
        tenantId,
        warehouseId: to.warehouseId,
        variantId: line.variantId,
        quantity: line.restock,
        type: 'RETURN',
        referenceType: 'pos_return',
        referenceId: to.id,
        note: to.note,
        actorId: userId,
      });
    }
  }
}
