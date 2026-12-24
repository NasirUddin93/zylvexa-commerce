import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type CustomerSalesRowDto,
  type PaymentReportAmountsDto,
  type PaymentReportDto,
  type ProductSalesRowDto,
  type SalesChannel,
  type SalesFiguresDto,
  type SalesReportDto,
} from '@zylvexa/contracts';
import { addDecimal, roundMoney, subtractDecimal } from '@zylvexa/shared-utils';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { decimalToString, iso } from '../../common/utils/serialize';
import { PrismaService } from '../../database/prisma.service';
import {
  type PeriodReportDto,
  type ProductReportQueryDto,
  type SalesGroup,
  type SalesReportQueryDto,
} from './dto/report.dto';
import { during, inWarehouses, type PeriodScope, ReportScopeService } from './report-scope.service';
import { pageOf, type Paging } from './paging';
import { salesFacts } from './sales-facts';

type Amounts = Record<
  'gross' | 'discounts' | 'returns' | 'deliveryFees' | 'refunds' | 'cost' | 'tax',
  Prisma.Decimal
>;
type FiguresRow = Amounts & {
  currency: string;
  saleCount: number;
  quantity: number;
  uncostedQuantity: number;
};

const FIGURES = Prisma.sql`
  (count(DISTINCT sale_id) FILTER (WHERE kind = 'SALE')
    - count(DISTINCT sale_id) FILTER (WHERE kind = 'FAILED'))::int AS "saleCount",
  sum(quantity)::int AS quantity,
  sum(gross) AS gross, sum(discounts) AS discounts, sum(returns) AS returns,
  sum(delivery_fees) AS "deliveryFees", sum(refunds) AS refunds, sum(tax) AS tax, sum(cost) AS cost,
  sum(uncosted)::int AS "uncostedQuantity"`;

/** Before tax, with delivery and refunds. */
const REVENUE = Prisma.sql`sum(gross - discounts - returns + delivery_fees - refunds)`;

/** Rounds each amount first, so that the figures on paper always add up. */
export function toFigures(r: FiguresRow): SalesFiguresDto {
  const { currency } = r;
  const money = (value: Prisma.Decimal) => roundMoney(decimalToString(value), currency);
  const [gross, discounts, returns, deliveryFees, refunds, cost, tax] = [
    r.gross,
    r.discounts,
    r.returns,
    r.deliveryFees,
    r.refunds,
    r.cost,
    r.tax,
  ].map(money);
  const revenue = roundMoney(
    subtractDecimal(
      addDecimal(subtractDecimal(subtractDecimal(gross, discounts), returns), deliveryFees),
      refunds,
    ),
    currency,
  );
  return {
    currency,
    saleCount: r.saleCount,
    quantity: r.quantity,
    gross,
    discounts,
    returns,
    deliveryFees,
    refunds,
    revenue,
    cost,
    profit: roundMoney(subtractDecimal(revenue, cost), currency),
    tax,
    uncostedQuantity: r.uncostedQuantity,
  };
}

/** What was sold, what it earned, and the money that came in. */
@Injectable()
export class SalesReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async sales(ctx: TenantContext, q: SalesReportQueryDto): Promise<SalesReportDto> {
    const period = await this.scope.period(ctx, q);
    if (q.groupBy === 'day' && period.days > 366) {
      throw AppException.badRequest('Choose at most one year, or group by month');
    }
    const { key, label, join } = this.group(q.groupBy, period);
    // One pass gives the rows and the totals. `isTotal` tells them apart.
    const rows = await this.prisma.$queryRaw<
      (FiguresRow & { isTotal: boolean; key: string | null; label: string | null })[]
    >`
      SELECT currency, key, label, grouping(key) = 1 AS "isTotal", ${FIGURES}
      FROM (
        SELECT f.*, ${key} AS key, ${label} AS label
        FROM (${salesFacts(period, q.channel)}) f ${join}
      ) keyed
      GROUP BY GROUPING SETS ((currency), (currency, key, label))
      ORDER BY currency, label, key`;
    return {
      timezone: period.timezone,
      totals: rows.filter((r) => r.isTotal).map(toFigures),
      rows: rows
        .filter((r) => !r.isTotal)
        .map((r) => ({ key: r.key!, label: r.label!, ...toFigures(r) })),
    };
  }

  private group(by: SalesGroup, { timezone, tenantId }: PeriodScope) {
    const time = (format: string) => {
      const key = Prisma.sql`to_char(f.at AT TIME ZONE ${timezone}, ${format})`;
      return { key, label: key, join: Prisma.empty };
    };
    switch (by) {
      case 'day':
        return time('YYYY-MM-DD');
      case 'month':
        return time('YYYY-MM');
      case 'channel':
        return { key: Prisma.sql`f.channel`, label: Prisma.sql`f.channel`, join: Prisma.empty };
      case 'branch':
        return {
          key: Prisma.sql`b.id::text`,
          label: Prisma.sql`b.name`,
          join: Prisma.sql`
            JOIN warehouses w ON w.tenant_id = ${tenantId}::uuid AND w.id = f.warehouse_id
            JOIN branches b ON b.tenant_id = w.tenant_id AND b.id = w.branch_id`,
        };
    }
  }

  async products(
    ctx: TenantContext,
    q: ProductReportQueryDto,
    paging: Paging = q.pagination,
  ): Promise<Paginated<ProductSalesRowDto>> {
    const period = await this.scope.period(ctx, q);
    const sort = Prisma.raw({ quantity: '4', revenue: '5', profit: '7' }[q.sortBy ?? 'revenue']);
    const direction = Prisma.raw(q.sortOrder === 'asc' ? 'ASC' : 'DESC');
    const rows = await this.prisma.$queryRaw<
      (Omit<ProductSalesRowDto, 'revenue' | 'cost' | 'profit'> &
        Record<'revenue' | 'cost' | 'profit', Prisma.Decimal> & { total: number })[]
    >`
      SELECT g.variant_id AS "variantId", v.sku, p.name || ' - ' || v.name AS name,
        g.quantity, g.revenue, g.cost, g.revenue - g.cost AS profit, g.currency,
        count(*) OVER ()::int AS total
      FROM (
        SELECT variant_id, currency, sum(quantity)::int AS quantity, ${REVENUE} AS revenue,
          sum(cost) AS cost
        FROM (${salesFacts(period, q.channel)}) f
        WHERE variant_id IS NOT NULL
        GROUP BY variant_id, currency
      ) g
      JOIN product_variants v ON v.tenant_id = ${ctx.tenantId}::uuid AND v.id = g.variant_id
      JOIN products p ON p.tenant_id = v.tenant_id AND p.id = v.product_id
      ORDER BY ${sort} ${direction}, v.sku, g.currency
      LIMIT ${paging.take} OFFSET ${paging.skip}`;
    return pageOf(rows, paging, ({ total: _, ...r }) => {
      const revenue = roundMoney(decimalToString(r.revenue), r.currency);
      const cost = roundMoney(decimalToString(r.cost), r.currency);
      return {
        ...r,
        revenue,
        cost,
        profit: roundMoney(subtractDecimal(revenue, cost), r.currency),
      };
    });
  }

  async customers(
    ctx: TenantContext,
    q: PeriodReportDto,
    paging: Paging = q.pagination,
  ): Promise<Paginated<CustomerSalesRowDto>> {
    const period = await this.scope.period(ctx, q);
    const rows = await this.prisma.$queryRaw<
      (Omit<CustomerSalesRowDto, 'revenue' | 'lastOrderAt'> & {
        revenue: Prisma.Decimal;
        lastOrderAt: Date | null;
        total: number;
      })[]
    >`
      SELECT g.*, c.name, c.email, count(*) OVER ()::int AS total
      FROM (
        SELECT customer_id AS "customerId", currency,
          (count(DISTINCT sale_id) FILTER (WHERE kind = 'SALE')
            - count(DISTINCT sale_id) FILTER (WHERE kind = 'FAILED'))::int AS "orderCount",
          sum(quantity)::int AS quantity, ${REVENUE} AS revenue,
          max(at) FILTER (WHERE kind = 'SALE') AS "lastOrderAt"
        FROM (${salesFacts(period, 'ONLINE')}) f
        GROUP BY customer_id, currency
      ) g
      JOIN customers c ON c.tenant_id = ${ctx.tenantId}::uuid AND c.id = g."customerId"
      ORDER BY g.revenue DESC, c.name, c.id, g.currency
      LIMIT ${paging.take} OFFSET ${paging.skip}`;
    return pageOf(rows, paging, ({ total: _, ...r }) => ({
      ...r,
      revenue: roundMoney(decimalToString(r.revenue), r.currency),
      lastOrderAt: iso(r.lastOrderAt),
    }));
  }

  /** Counts money when it moved, so an order paid on delivery counts when staff record the cash. */
  async payments(ctx: TenantContext, q: PeriodReportDto): Promise<PaymentReportDto> {
    const period = await this.scope.period(ctx, q);
    const { tenantId } = ctx;
    const visible = inWarehouses(Prisma.sql`o.warehouse_id`, period);
    const rows = await this.prisma.$queryRaw<
      {
        channel: SalesChannel;
        method: string;
        currency: string;
        paymentCount: number;
        received: Prisma.Decimal;
        refundCount: number;
        refunded: Prisma.Decimal;
      }[]
    >`
      SELECT channel, method, currency, count(received)::int AS "paymentCount",
        coalesce(sum(received), 0) AS received, count(refunded)::int AS "refundCount",
        coalesce(sum(refunded), 0) AS refunded
      FROM (
        SELECT 'POS' AS channel, p.method::text AS method, o.currency, p.amount AS received,
          NULL::numeric AS refunded
        FROM pos_payments p
        JOIN pos_sales o ON o.tenant_id = p.tenant_id AND o.id = p.sale_id
        WHERE p.tenant_id = ${tenantId}::uuid AND ${during(Prisma.sql`p.created_at`, period)}
          AND ${visible}
        UNION ALL
        SELECT 'POS', o.refund_method::text, o.currency, NULL, o.total
        FROM pos_returns o
        WHERE o.tenant_id = ${tenantId}::uuid AND o.total > 0
          AND ${during(Prisma.sql`o.created_at`, period)} AND ${visible}
        UNION ALL
        SELECT 'ONLINE', p.method::text, o.currency, p.amount, NULL
        FROM order_payments p
        JOIN orders o ON o.tenant_id = p.tenant_id AND o.id = p.order_id
        WHERE p.tenant_id = ${tenantId}::uuid AND ${during(Prisma.sql`p.created_at`, period)}
          AND ${visible}
        UNION ALL
        SELECT 'ONLINE', p.method::text, o.currency, NULL, r.amount
        FROM refunds r
        JOIN order_payments p ON p.tenant_id = r.tenant_id AND p.id = r.order_payment_id
        JOIN orders o ON o.tenant_id = r.tenant_id AND o.id = r.order_id
        WHERE r.tenant_id = ${tenantId}::uuid AND r.status = 'SUCCEEDED'
          AND ${during(Prisma.sql`r.completed_at`, period)} AND ${visible}
      ) money
      GROUP BY channel, method, currency
      ORDER BY currency, channel DESC, method`;

    const totals = new Map<string, PaymentReportAmountsDto>();
    const mapped = rows.map(({ channel, method, ...r }) => {
      const received = roundMoney(decimalToString(r.received), r.currency);
      const refunded = roundMoney(decimalToString(r.refunded), r.currency);
      const amounts = { ...r, received, refunded, net: subtract(received, refunded, r.currency) };
      const sum = totals.get(r.currency);
      totals.set(r.currency, sum ? add(sum, amounts) : amounts);
      return { channel, method, ...amounts };
    });
    return { totals: [...totals.values()], rows: mapped };
  }
}

const subtract = (a: string, b: string, currency: string) =>
  roundMoney(subtractDecimal(a, b), currency);

function add(a: PaymentReportAmountsDto, b: PaymentReportAmountsDto): PaymentReportAmountsDto {
  const plus = (x: string, y: string) => roundMoney(addDecimal(x, y), a.currency);
  return {
    currency: a.currency,
    paymentCount: a.paymentCount + b.paymentCount,
    received: plus(a.received, b.received),
    refundCount: a.refundCount + b.refundCount,
    refunded: plus(a.refunded, b.refunded),
    net: plus(a.net, b.net),
  };
}
