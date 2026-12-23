import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type PurchaseProductReportRowDto,
  type PurchaseReportRowDto,
  type PurchaseSummaryReportDto,
} from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { type PurchaseReportDto } from './dto/purchase.dto';

const ZERO = new Prisma.Decimal(0);

interface Bucket {
  currency: string;
  receiptCount: number;
  returnCount: number;
  received: Prisma.Decimal;
  returned: Prisma.Decimal;
}

const emptyBucket = (currency: string): Bucket => ({
  currency,
  receiptCount: 0,
  returnCount: 0,
  received: ZERO,
  returned: ZERO,
});

const toRow = (b: Bucket): PurchaseReportRowDto => ({
  currency: b.currency,
  receiptCount: b.receiptCount,
  returnCount: b.returnCount,
  received: b.received.toFixed(),
  returned: b.returned.toFixed(),
  net: b.received.minus(b.returned).toFixed(),
});

function bucket<T>(map: Map<string, T>, key: string, create: () => T): T {
  const existing = map.get(key);
  if (existing) return existing;
  const created = create();
  map.set(key, created);
  return created;
}

/**
 * Purchase reports count goods actually received or returned in the period, so they agree with
 * the stock ledger. Amounts in different currencies are never added together.
 */
@Injectable()
export class PurchaseReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InventoryAccessService,
  ) {}

  async summary(ctx: TenantContext, q: PurchaseReportDto): Promise<PurchaseSummaryReportDto> {
    const where = await this.where(ctx, q);
    const args = {
      by: ['supplierId', 'currency'] as ('supplierId' | 'currency')[],
      where,
      _count: { _all: true as const },
      _sum: { total: true as const },
    };
    const [receipts, returns] = await Promise.all([
      this.prisma.goodsReceipt.groupBy(args),
      this.prisma.supplierReturn.groupBy(args),
    ]);

    const totals = new Map<string, Bucket>();
    const suppliers = new Map<string, Bucket & { supplierId: string }>();
    const buckets = (r: { supplierId: string; currency: string }) => [
      bucket(totals, r.currency, () => emptyBucket(r.currency)),
      bucket(suppliers, `${r.supplierId}:${r.currency}`, () => ({
        ...emptyBucket(r.currency),
        supplierId: r.supplierId,
      })),
    ];
    for (const r of receipts) {
      for (const b of buckets(r)) {
        b.receiptCount += r._count._all;
        b.received = b.received.plus(r._sum.total ?? ZERO);
      }
    }
    for (const r of returns) {
      for (const b of buckets(r)) {
        b.returnCount += r._count._all;
        b.returned = b.returned.plus(r._sum.total ?? ZERO);
      }
    }

    const names = await this.prisma.supplier.findMany({
      where: {
        tenantId: ctx.tenantId,
        id: { in: [...new Set([...suppliers.values()].map((s) => s.supplierId))] },
      },
      select: { id: true, name: true },
    });
    const nameById = new Map(names.map((s) => [s.id, s.name]));
    return {
      totals: [...totals.values()].map(toRow),
      bySupplier: [...suppliers.values()]
        .map((s) => ({
          supplierId: s.supplierId,
          supplierName: nameById.get(s.supplierId) ?? '',
          ...toRow(s),
        }))
        .sort((a, b) => a.supplierName.localeCompare(b.supplierName)),
    };
  }

  async byProduct(
    ctx: TenantContext,
    q: PurchaseReportDto,
  ): Promise<PurchaseProductReportRowDto[]> {
    const where = await this.where(ctx, q);
    // Grouped per currency, because Prisma cannot group items by a column of their parent.
    const currencies = await this.prisma.goodsReceipt.findMany({
      where: { tenantId: ctx.tenantId },
      distinct: ['currency'],
      select: { currency: true },
    });

    const rows: PurchaseProductReportRowDto[] = [];
    for (const { currency } of currencies) {
      const header = { ...where, currency };
      const [received, returned] = await Promise.all([
        this.prisma.goodsReceiptItem.groupBy({
          by: ['variantId'],
          where: { tenantId: ctx.tenantId, goodsReceipt: header },
          _sum: { quantity: true, subtotal: true },
        }),
        this.prisma.supplierReturnItem.groupBy({
          by: ['variantId'],
          where: { tenantId: ctx.tenantId, supplierReturn: header },
          _sum: { quantity: true, subtotal: true },
        }),
      ]);
      const inById = new Map(received.map((r) => [r.variantId, r._sum]));
      const outById = new Map(returned.map((r) => [r.variantId, r._sum]));
      const variants = await this.prisma.productVariant.findMany({
        where: {
          tenantId: ctx.tenantId,
          id: { in: [...new Set([...inById.keys(), ...outById.keys()])] },
        },
        select: { id: true, sku: true, name: true, product: { select: { name: true } } },
        orderBy: { sku: 'asc' },
      });
      for (const v of variants) {
        const receivedQuantity = inById.get(v.id)?.quantity ?? 0;
        const returnedQuantity = outById.get(v.id)?.quantity ?? 0;
        rows.push({
          variantId: v.id,
          sku: v.sku,
          name: `${v.product.name} - ${v.name}`,
          currency,
          receivedQuantity,
          returnedQuantity,
          netQuantity: receivedQuantity - returnedQuantity,
          netCost: (inById.get(v.id)?.subtotal ?? ZERO)
            .minus(outById.get(v.id)?.subtotal ?? ZERO)
            .toFixed(),
        });
      }
    }
    return rows;
  }

  private async where(ctx: TenantContext, q: PurchaseReportDto) {
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (from >= to) throw AppException.badRequest('"from" must be before "to"');
    return {
      tenantId: ctx.tenantId,
      supplierId: q.supplierId,
      warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId),
      createdAt: { gte: from, lt: to },
    };
  }
}
