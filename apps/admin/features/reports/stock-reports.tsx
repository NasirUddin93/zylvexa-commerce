'use client';

import {
  type InventoryBalanceDto,
  type StockMovementRowDto,
  type StockValueReportDto,
  type StockValueRowDto,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { Card, CardHeader, CardTitle } from '@zylvexa/ui';
import { type Column, DataTable } from '@/components/data-table';
import { groupDigits } from '@/lib/format';
import { ReportFilters, useReportFilters } from './report-filters';
import { ReportPages, ReportResult, Stats } from './report-parts';

const product: Column<{ name: string; sku: string }>[] = [
  { header: 'Product', cell: (r) => <span className="font-medium">{r.name}</span> },
  { header: 'SKU', cell: (r) => <span className="font-mono text-xs">{r.sku}</span> },
];
const VALUE_COLUMNS: Column<StockValueRowDto>[] = [
  ...product,
  { header: 'Units', right: true, cell: (r) => r.units },
  {
    header: 'Unit cost',
    right: true,
    cell: (r) => (r.uncostedUnits ? 'Not set' : formatMoney(r.unitCost, r.currency)),
  },
  { header: 'Value at cost', right: true, cell: (r) => formatMoney(r.cost, r.currency) },
  { header: 'At selling price', right: true, cell: (r) => formatMoney(r.retail, r.currency) },
];
const WAREHOUSE_COLUMNS: Column<StockValueReportDto['byWarehouse'][number]>[] = [
  { header: 'Warehouse', cell: (r) => <span className="font-medium">{r.warehouseName}</span> },
  { header: 'Units', right: true, cell: (r) => r.units },
  { header: 'Value at cost', right: true, cell: (r) => formatMoney(r.cost, r.currency) },
  { header: 'At selling price', right: true, cell: (r) => formatMoney(r.retail, r.currency) },
];

export function StockValue() {
  const { query } = useReportFilters(false);
  return (
    <div className="space-y-6">
      <ReportFilters period={false} path="/reports/stock-value/products" />
      <ReportResult<StockValueReportDto>
        path="/reports/stock-value"
        query={query}
        isEmpty={(r) => !r.totals.length && !r.inTransit.length}
      >
        {({ totals, byWarehouse, inTransit }) => (
          <>
            {totals.map((t) => (
              <Stats
                key={t.currency}
                items={[
                  {
                    label: 'Stock value now',
                    value: formatMoney(t.cost, t.currency),
                    hint: t.uncostedUnits
                      ? `Too low: ${groupDigits(t.uncostedUnits)} units have no cost price`
                      : "At today's cost prices",
                  },
                  {
                    label: 'At selling prices',
                    value: formatMoney(t.retail, t.currency),
                    hint: 'Without tax',
                  },
                  { label: 'Units in stock', value: t.units },
                ]}
              />
            ))}
            {inTransit.map((t) => (
              <p key={t.currency} className="text-sm text-slate-600">
                Another {groupDigits(t.units)} units worth {formatMoney(t.cost, t.currency)} are on
                the way between warehouses.
              </p>
            ))}
            {byWarehouse.length > 1 ? (
              <Card>
                <CardHeader>
                  <CardTitle>By warehouse</CardTitle>
                </CardHeader>
                <DataTable
                  columns={WAREHOUSE_COLUMNS}
                  rows={byWarehouse}
                  rowKey={(r) => `${r.warehouseId}-${r.currency}`}
                />
              </Card>
            ) : null}
          </>
        )}
      </ReportResult>
      <ReportPages<StockValueRowDto>
        key={JSON.stringify(query)}
        path="/reports/stock-value/products"
        query={query}
        columns={VALUE_COLUMNS}
        rowKey={(r) => r.variantId}
        empty="No products in stock"
      />
    </div>
  );
}

const MOVEMENT_COLUMNS: Column<StockMovementRowDto>[] = [
  ...product,
  { header: 'Opening', right: true, cell: (r) => r.opening },
  { header: 'Received', right: true, cell: (r) => r.received },
  { header: 'Sold', right: true, cell: (r) => r.sold },
  { header: 'Returned', right: true, cell: (r) => r.returned },
  { header: 'Adjusted', right: true, cell: (r) => r.adjusted },
  { header: 'Transferred', right: true, cell: (r) => r.transferred },
  { header: 'Closing', right: true, cell: (r) => r.closing },
];

export function StockMovements() {
  const { query } = useReportFilters();
  return (
    <div className="space-y-6">
      <ReportFilters path="/reports/stock-movements" />
      <ReportPages<StockMovementRowDto>
        key={JSON.stringify(query)}
        path="/reports/stock-movements"
        query={query}
        columns={MOVEMENT_COLUMNS}
        rowKey={(r) => r.variantId}
        empty="No stock moved in this period"
      />
    </div>
  );
}

const LOW_COLUMNS: Column<InventoryBalanceDto>[] = [
  { header: 'Product', cell: (r) => <span className="font-medium">{r.productName}</span> },
  { header: 'SKU', cell: (r) => <span className="font-mono text-xs">{r.sku}</span> },
  { header: 'Warehouse', cell: (r) => r.warehouseName },
  { header: 'Available', right: true, cell: (r) => r.available },
  { header: 'Reorder at', right: true, cell: (r) => r.lowStockThreshold },
];

export function LowStock() {
  const { query } = useReportFilters(false);
  return (
    <div className="space-y-6">
      <ReportFilters period={false} />
      <ReportPages<InventoryBalanceDto>
        key={JSON.stringify(query)}
        path="/inventory/balances"
        query={{ ...query, lowStock: 'true' }}
        columns={LOW_COLUMNS}
        rowKey={(r) => `${r.warehouseId}-${r.variantId}`}
        empty="No product is at or below its reorder level"
      />
    </div>
  );
}
