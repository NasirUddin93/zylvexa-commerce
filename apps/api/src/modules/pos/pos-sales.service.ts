import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { PERMISSIONS, type PosReceiptDto, type PosSaleDto } from '@zylvexa/contracts';
import { compareDecimal } from '@zylvexa/shared-utils';
import { hasPermission, type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { StockLedgerService } from '../inventory/stock-ledger.service';
import { type CreateSaleDto, type ListSalesDto, type SaleItemDto } from './dto/pos.dto';
import { PosSessionsService } from './pos-sessions.service';
import { saleInclude, type SaleRow, toSaleDto } from './pos.mapper';
import { priceSale, settlePayments } from './sale-amounts';

/**
 * POS sales. The sale, its payments and the stock ledger entries commit in one transaction;
 * the ledger locks each balance row, so concurrent terminals cannot sell the same unit twice.
 */
@Injectable()
export class PosSalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: PosSessionsService,
    private readonly ledger: StockLedgerService,
    private readonly access: InventoryAccessService,
    private readonly audit: AuditService,
  ) {}

  async create(ctx: TenantContext, sessionId: string, dto: CreateSaleDto): Promise<PosSaleDto> {
    if (
      !hasPermission(ctx, PERMISSIONS.POS_DISCOUNT) &&
      dto.items.some((i) => compareDecimal(i.discount ?? '0', '0') > 0)
    ) {
      throw AppException.forbidden('You do not have permission to give discounts');
    }
    return this.prisma.transaction(async (tx) => {
      const session = await this.sessions.lockOpen(tx, ctx, sessionId);
      // Managers can see and close other sessions, but the drawer belongs to one cashier.
      if (session.cashierId !== ctx.userId) {
        throw AppException.forbidden('Only the cashier who opened the session can sell in it');
      }
      const { currency, warehouseId } = session;

      const items = await this.sellable(tx, ctx, dto.items, currency);
      const { lines, totals } = priceSale(items, currency);
      if (compareDecimal(totals.total, dto.expectedTotal) !== 0) {
        throw AppException.conflict('Prices have changed. Review the total and try again', [
          { expectedTotal: dto.expectedTotal, total: totals.total },
        ]);
      }
      const { payments, changeDue } = settlePayments(totals.total, dto.payments, currency);

      // One sequence per terminal: tills never wait for each other to get a receipt number.
      const number = await nextDocumentNumber(
        tx,
        ctx.tenantId,
        `pos_sale:${session.terminalId}`,
        session.terminal.code,
      );
      const { id } = await tx.posSale.create({
        data: {
          tenantId: ctx.tenantId,
          number,
          sessionId,
          warehouseId,
          currency,
          ...totals,
          changeDue,
          note: dto.note,
        },
      });
      await tx.posSaleItem.createMany({
        data: lines.map(({ trackInventory: _, ...l }) => ({
          ...l,
          tenantId: ctx.tenantId,
          saleId: id,
        })),
      });
      await tx.posPayment.createMany({
        data: payments.map((p) => ({ ...p, tenantId: ctx.tenantId, saleId: id })),
      });

      const stocked = lines.filter((l) => l.trackInventory).map((l) => ({ ...l, warehouseId }));
      for (const item of StockLedgerService.sortKeys(stocked)) {
        await this.ledger.applyMovement(tx, {
          tenantId: ctx.tenantId,
          warehouseId,
          variantId: item.variantId,
          quantity: -item.quantity,
          type: 'SALE',
          referenceType: 'pos_sale',
          referenceId: id,
          note: number,
          actorId: ctx.userId,
        });
      }

      await this.audit.record(
        {
          action: 'pos_sale.created',
          entityType: 'pos_sale',
          entityId: id,
          metadata: { number, sessionId, currency, ...totals },
        },
        tx,
      );
      return toSaleDto(await tx.posSale.findUniqueOrThrow({ where: { id }, include: saleInclude }));
    });
  }

  async get(ctx: TenantContext, id: string): Promise<PosSaleDto> {
    return toSaleDto(await this.find(ctx, id));
  }

  async receipt(ctx: TenantContext, id: string): Promise<PosReceiptDto> {
    const sale = await this.find(ctx, id);
    const [tenant, { branch }] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: ctx.tenantId },
        select: { name: true, timezone: true },
      }),
      this.prisma.warehouse.findUniqueOrThrow({
        where: { id: sale.warehouseId },
        select: { branch: { select: { name: true, address: true, phone: true } } },
      }),
    ]);
    return { business: tenant, branch, sale: toSaleDto(sale) };
  }

  async list(ctx: TenantContext, q: ListSalesDto): Promise<Paginated<PosSaleDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const where: Prisma.PosSaleWhereInput = {
      tenantId: ctx.tenantId,
      sessionId: q.sessionId,
      warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId),
      session: this.visible(ctx),
      ...(q.search ? { number: { contains: q.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.posSale.findMany({
        where,
        include: saleInclude,
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.posSale.count({ where }),
    ]);
    return new Paginated(rows.map(toSaleDto), page, pageSize, total);
  }

  /** Goods may come back to someone else than the cashier who sold them. */
  private visible(ctx: TenantContext) {
    return hasPermission(ctx, PERMISSIONS.POS_REFUND) ? {} : this.sessions.visible(ctx);
  }

  async find(
    ctx: TenantContext,
    id: string,
    client: Tx | PrismaService = this.prisma,
  ): Promise<SaleRow> {
    const sale = await client.posSale.findFirst({
      where: { id, tenantId: ctx.tenantId, session: this.visible(ctx) },
      include: saleInclude,
    });
    if (!sale) throw AppException.notFound('POS sale');
    await this.access.warehouse(ctx, sale.warehouseId, client);
    return sale;
  }

  /** Takes names, prices, costs and tax from the catalog; the client only sends quantities. */
  private async sellable(tx: Tx, ctx: TenantContext, items: SaleItemDto[], currency: string) {
    const variants = await tx.productVariant.findMany({
      where: {
        tenantId: ctx.tenantId,
        id: { in: items.map((i) => i.variantId) },
        isActive: true,
        product: { status: 'ACTIVE' },
        currency,
      },
      include: { product: { select: { name: true, taxRate: true, trackInventory: true } } },
    });
    const byId = new Map(variants.map((v) => [v.id, v]));
    const missing = items.filter((i) => !byId.has(i.variantId));
    if (missing.length > 0) {
      throw AppException.badRequest(
        'Some products cannot be sold',
        missing.map((i) => ({ variantId: i.variantId })),
      );
    }
    return items.map((i) => {
      const v = byId.get(i.variantId)!;
      return {
        variantId: v.id,
        sku: v.sku,
        productName: v.product.name,
        variantName: v.name,
        quantity: i.quantity,
        unitPrice: v.price.toFixed(),
        unitCost: v.costPrice.toFixed(),
        taxRate: v.product.taxRate.toFixed(),
        discount: i.discount ?? '0',
        trackInventory: v.product.trackInventory,
      };
    });
  }
}
