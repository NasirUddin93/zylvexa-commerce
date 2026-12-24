import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type StockMovementRowDto,
  type StockValueDto,
  type StockValueReportDto,
  type StockValueRowDto,
} from '@zylvexa/contracts';
import { roundMoney } from '@zylvexa/shared-utils';
import { type TenantContext } from '../../common/context/tenant-context';
import { type Paginated } from '../../common/http/paginated';
import { decimalToString } from '../../common/utils/serialize';
import { PrismaService } from '../../database/prisma.service';
import { type PeriodReportDto, type StockReportQueryDto } from './dto/report.dto';
import { pageOf, type Paging } from './paging';
import { during, inWarehouses, ReportScopeService } from './report-scope.service';

type ValueRow = Omit<StockValueDto, 'cost' | 'retail'> & Record<'cost' | 'retail', Prisma.Decimal>;

/** Totals of rows that have a quantity `q` and join the variant as `v`. */
const VALUE = Prisma.sql`
  v.currency, sum(q)::int AS units, sum(q * v.cost_price) AS cost, sum(q * v.price) AS retail,
  coalesce(sum(q) FILTER (WHERE v.cost_price = 0), 0)::int AS "uncostedUnits"`;

const toValue = ({ currency, units, cost, retail, uncostedUnits }: ValueRow): StockValueDto => ({
  currency,
  units,
  cost: roundMoney(decimalToString(cost), currency),
  retail: roundMoney(decimalToString(retail), currency),
  uncostedUnits,
});

/** What is in stock and what it is worth, from the stock balances and the stock ledger. */
@Injectable()
export class StockReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async value(ctx: TenantContext, q: StockReportQueryDto): Promise<StockValueReportDto> {
    const scope = await this.scope.warehouses(ctx, q.warehouseId);
    const tenantId = Prisma.sql`${ctx.tenantId}::uuid`;
    const [rows, inTransit] = await Promise.all([
      this.prisma.$queryRaw<
        (ValueRow & { isTotal: boolean; warehouseId: string; warehouseName: string })[]
      >`
        SELECT ${VALUE}, w.id AS "warehouseId", w.name AS "warehouseName",
          grouping(w.id) = 1 AS "isTotal"
        FROM (SELECT warehouse_id, variant_id, on_hand AS q FROM inventory_balances b
          WHERE b.tenant_id = ${tenantId} AND b.on_hand > 0
            AND ${inWarehouses(Prisma.sql`b.warehouse_id`, scope)}) b
        JOIN product_variants v ON v.tenant_id = ${tenantId} AND v.id = b.variant_id
        JOIN warehouses w ON w.tenant_id = ${tenantId} AND w.id = b.warehouse_id
        GROUP BY GROUPING SETS ((v.currency), (v.currency, w.id, w.name))
        ORDER BY v.currency, w.name, w.id`,
      this.prisma.$queryRaw<ValueRow[]>`
        SELECT ${VALUE}
        FROM (SELECT i.variant_id, i.quantity - i.received_quantity AS q
          FROM stock_transfers t
          JOIN stock_transfer_items i ON i.tenant_id = t.tenant_id AND i.transfer_id = t.id
          WHERE t.tenant_id = ${tenantId} AND t.status IN ('IN_TRANSIT', 'PARTIALLY_RECEIVED')
            AND i.quantity > i.received_quantity
            AND ${inWarehouses(Prisma.sql`t.source_warehouse_id`, scope)}) s
        JOIN product_variants v ON v.tenant_id = ${tenantId} AND v.id = s.variant_id
        GROUP BY v.currency
        ORDER BY v.currency`,
    ]);
    return {
      totals: rows.filter((r) => r.isTotal).map(toValue),
      byWarehouse: rows
        .filter((r) => !r.isTotal)
        .map((r) => ({
          warehouseId: r.warehouseId,
          warehouseName: r.warehouseName,
          ...toValue(r),
        })),
      inTransit: inTransit.map(toValue),
    };
  }

  async valueByProduct(
    ctx: TenantContext,
    q: StockReportQueryDto,
    paging: Paging = q.pagination,
  ): Promise<Paginated<StockValueRowDto>> {
    const scope = await this.scope.warehouses(ctx, q.warehouseId);
    const rows = await this.prisma.$queryRaw<
      (ValueRow & {
        variantId: string;
        sku: string;
        name: string;
        unitCost: Prisma.Decimal;
        total: number;
      })[]
    >`
      SELECT ${VALUE}, v.id AS "variantId", v.sku, p.name || ' - ' || v.name AS name,
        v.cost_price AS "unitCost", count(*) OVER ()::int AS total
      FROM (SELECT variant_id, sum(on_hand)::int AS q FROM inventory_balances b
        WHERE b.tenant_id = ${ctx.tenantId}::uuid AND b.on_hand > 0
          AND ${inWarehouses(Prisma.sql`b.warehouse_id`, scope)}
        GROUP BY variant_id) s
      JOIN product_variants v ON v.tenant_id = ${ctx.tenantId}::uuid AND v.id = s.variant_id
      JOIN products p ON p.tenant_id = v.tenant_id AND p.id = v.product_id
      GROUP BY v.id, p.id
      ORDER BY cost DESC, v.sku
      LIMIT ${paging.take} OFFSET ${paging.skip}`;
    return pageOf(rows, paging, (r) => ({
      variantId: r.variantId,
      sku: r.sku,
      name: r.name,
      unitCost: decimalToString(r.unitCost),
      ...toValue(r),
    }));
  }

  /** Products whose stock moved in the period. */
  async movements(
    ctx: TenantContext,
    q: PeriodReportDto,
    paging: Paging = q.pagination,
  ): Promise<Paginated<StockMovementRowDto>> {
    const period = await this.scope.period(ctx, q);
    const visible = inWarehouses(Prisma.sql`m.warehouse_id`, period);
    const sum = (types: string[]) => Prisma.sql`
      coalesce(sum(m.quantity) FILTER (WHERE m.created_at >= ${period.start}
        AND m.type::text IN (${Prisma.join(types)})), 0)::int`;
    const rows = await this.prisma.$queryRaw<(StockMovementRowDto & { total: number })[]>`
      WITH moved AS (
        SELECT DISTINCT m.variant_id FROM inventory_movements m
        WHERE m.tenant_id = ${ctx.tenantId}::uuid AND ${during(Prisma.sql`m.created_at`, period)}
          AND ${visible}
      ), page AS (
        SELECT v.id, v.sku, p.name || ' - ' || v.name AS name, count(*) OVER ()::int AS total
        FROM moved
        JOIN product_variants v ON v.tenant_id = ${ctx.tenantId}::uuid AND v.id = moved.variant_id
        JOIN products p ON p.tenant_id = v.tenant_id AND p.id = v.product_id
        ORDER BY v.sku
        LIMIT ${paging.take} OFFSET ${paging.skip}
      )
      SELECT page.id AS "variantId", page.sku, page.name, page.total,
        coalesce(sum(m.quantity) FILTER (WHERE m.created_at < ${period.start}), 0)::int AS opening,
        ${sum(['RECEIPT', 'PURCHASE_RETURN'])} AS received,
        ${sum(['SALE', 'RESERVATION_CONSUMED'])} AS sold,
        ${sum(['RETURN'])} AS returned,
        ${sum(['ADJUSTMENT_IN', 'ADJUSTMENT_OUT'])} AS adjusted,
        ${sum(['TRANSFER_OUT', 'TRANSFER_IN', 'TRANSFER_CANCEL_RETURN'])} AS transferred,
        sum(m.quantity)::int AS closing
      FROM page
      JOIN inventory_movements m ON m.tenant_id = ${ctx.tenantId}::uuid AND m.variant_id = page.id
      WHERE m.created_at < ${period.end} AND ${visible}
      GROUP BY page.id, page.sku, page.name, page.total
      ORDER BY page.sku`;
    return pageOf(rows, paging, ({ total: _, ...r }) => r);
  }
}
