'use client';

import {
  type CustomerSalesRowDto,
  type PaymentReportDto,
  type ProductSalesRowDto,
  type SalesFiguresDto,
  type SalesReportDto,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, cn } from '@zylvexa/ui';
import { useState } from 'react';
import { type Column, DataTable } from '@/components/data-table';
import { formatDateTime, groupDigits, humanize } from '@/lib/format';
import { CHANNELS, ReportFilters, ReportSelect, useReportFilters } from './report-filters';
import { ReportPages, ReportResult, Stats } from './report-parts';
import { RevenueChart } from './revenue-chart';

const GROUPS = { day: 'Day', month: 'Month', branch: 'Branch', channel: 'Channel' };

const salesColumns = (groupBy: keyof typeof GROUPS): Column<SalesReportDto['rows'][number]>[] => [
  {
    header: GROUPS[groupBy],
    cell: (r) => (groupBy === 'channel' ? CHANNELS[r.key as 'POS' | 'ONLINE'] : r.label),
  },
  { header: 'Sales', right: true, cell: (r) => r.saleCount },
  { header: 'Units', right: true, cell: (r) => r.quantity },
  { header: 'Revenue', right: true, cell: (r) => formatMoney(r.revenue, r.currency) },
  { header: 'Cost of goods', right: true, cell: (r) => formatMoney(r.cost, r.currency) },
  { header: 'Gross profit', right: true, cell: (r) => formatMoney(r.profit, r.currency) },
  { header: 'Tax', right: true, cell: (r) => formatMoney(r.tax, r.currency) },
];

export function SalesReport() {
  const { query, range } = useReportFilters();
  const [groupBy, setGroupBy] = useState<keyof typeof GROUPS>('day');
  const [channel, setChannel] = useState('');
  const extra = { groupBy, channel };

  return (
    <div className="space-y-6">
      <ReportFilters path="/reports/sales" extra={extra}>
        <ReportSelect
          id="sales-group"
          label="Group by"
          value={groupBy}
          options={GROUPS}
          onChange={(v) => setGroupBy(v as keyof typeof GROUPS)}
        />
        <ReportSelect
          id="sales-channel"
          label="Channel"
          value={channel}
          options={CHANNELS}
          onChange={setChannel}
        />
      </ReportFilters>
      {/* The key drops the old figures when the grouping changes, which has other rows. */}
      <ReportResult<SalesReportDto>
        key={groupBy}
        path="/reports/sales"
        query={query && { ...query, ...extra }}
        isEmpty={(r) => !r.totals.length}
        empty="No sales in this period"
      >
        {({ totals, rows, timezone }) =>
          totals.map((total) => {
            const own = rows.filter((r) => r.currency === total.currency);
            return (
              <div key={total.currency} className="space-y-6">
                <SalesStats total={total} />
                {groupBy === 'day' || groupBy === 'month' ? (
                  <Card>
                    <CardHeader>
                      <CardTitle>
                        Revenue per {groupBy} ({total.currency})
                      </CardTitle>
                      <CardDescription>
                        Without tax. Days start at midnight in {timezone}.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <RevenueChart rows={own} from={range.days.from} to={range.days.to} />
                    </CardContent>
                  </Card>
                ) : null}
                <Card>
                  <DataTable columns={salesColumns(groupBy)} rows={own} rowKey={(r) => r.key} />
                </Card>
              </div>
            );
          })
        }
      </ReportResult>
    </div>
  );
}

function SalesStats({ total }: { total: SalesFiguresDto }) {
  const { currency } = total;
  return (
    <Stats
      items={[
        { label: 'Revenue', value: formatMoney(total.revenue, currency), hint: 'Without tax' },
        {
          label: 'Gross profit',
          value: formatMoney(total.profit, currency),
          hint: total.uncostedQuantity
            ? `Too high: ${groupDigits(total.uncostedQuantity)} units were sold without a cost price`
            : 'Revenue less cost of goods',
        },
        { label: 'Sales', value: total.saleCount, hint: 'Counter sales and shipped orders' },
        { label: 'Units', value: total.quantity, hint: 'Sold less returned' },
      ]}
    />
  );
}

export function ProfitAndLoss() {
  const { query } = useReportFilters();
  const extra = { groupBy: 'month' };
  return (
    <div className="space-y-6">
      <ReportFilters path="/reports/sales" extra={extra} />
      <ReportResult<SalesReportDto>
        path="/reports/sales"
        query={query && { ...query, ...extra }}
        isEmpty={(r) => !r.totals.length}
        empty="No sales in this period"
      >
        {({ totals }) =>
          totals.map((total) => <ProfitStatement key={total.currency} total={total} />)
        }
      </ReportResult>
    </div>
  );
}

function ProfitStatement({ total }: { total: SalesFiguresDto }) {
  const lines: { label: string; value: string; less?: boolean; sum?: boolean }[] = [
    { label: 'Gross sales', value: total.gross },
    { label: 'Discounts', value: total.discounts, less: true },
    { label: 'Returned and undelivered goods', value: total.returns, less: true },
    { label: 'Delivery fees', value: total.deliveryFees },
    { label: 'Other refunds', value: total.refunds, less: true },
    { label: 'Revenue', value: total.revenue, sum: true },
    { label: 'Cost of goods', value: total.cost, less: true },
    { label: 'Gross profit', value: total.profit, sum: true },
  ];
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Profit and loss ({total.currency})</CardTitle>
        <CardDescription>
          Without tax. Rent, salaries, courier charges and other expenses are not recorded here, so
          this ends with the gross profit.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl>
          {lines.map(({ label, value, less, sum }) => (
            <div
              key={label}
              className={cn(
                'flex justify-between gap-4 py-2 text-sm text-slate-600',
                sum && 'border-t border-slate-300 font-semibold text-slate-900',
              )}
            >
              <dt>{less ? `Less: ${label.toLowerCase()}` : label}</dt>
              <dd className="whitespace-nowrap tabular-nums">
                {formatMoney(value, total.currency)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-500">
          Tax collected on these sales: {formatMoney(total.tax, total.currency)}
        </p>
        {total.uncostedQuantity ? (
          <p className="mt-2 text-sm text-amber-800">
            {groupDigits(total.uncostedQuantity)} units were sold without a cost price, so the real
            profit is lower. Enter cost prices in Products.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

const PRODUCT_COLUMNS: Column<ProductSalesRowDto>[] = [
  { header: 'Product', cell: (r) => <span className="font-medium">{r.name}</span> },
  { header: 'SKU', cell: (r) => <span className="font-mono text-xs">{r.sku}</span> },
  { header: 'Units', right: true, cell: (r) => r.quantity },
  { header: 'Revenue', right: true, cell: (r) => formatMoney(r.revenue, r.currency) },
  { header: 'Cost of goods', right: true, cell: (r) => formatMoney(r.cost, r.currency) },
  { header: 'Gross profit', right: true, cell: (r) => formatMoney(r.profit, r.currency) },
];

export function ProductReport() {
  const { query } = useReportFilters();
  const [sortBy, setSortBy] = useState('revenue');
  const [channel, setChannel] = useState('');
  const extra = { sortBy, channel };
  const all = query && { ...query, ...extra };
  return (
    <div className="space-y-6">
      <ReportFilters path="/reports/products" extra={extra}>
        <ReportSelect
          id="product-sort"
          label="Best by"
          value={sortBy}
          options={{ revenue: 'Revenue', quantity: 'Units sold', profit: 'Gross profit' }}
          onChange={setSortBy}
        />
        <ReportSelect
          id="product-channel"
          label="Channel"
          value={channel}
          options={CHANNELS}
          onChange={setChannel}
        />
      </ReportFilters>
      <ReportPages<ProductSalesRowDto>
        key={JSON.stringify(all)}
        path="/reports/products"
        query={all}
        columns={PRODUCT_COLUMNS}
        rowKey={(r) => `${r.variantId}-${r.currency}`}
        empty="No products sold in this period"
      />
    </div>
  );
}

const CUSTOMER_COLUMNS: Column<CustomerSalesRowDto>[] = [
  {
    header: 'Customer',
    cell: (r) => (
      <>
        <span className="font-medium">{r.name}</span>
        <span className="block text-xs text-slate-500">{r.email}</span>
      </>
    ),
  },
  { header: 'Orders', right: true, cell: (r) => r.orderCount },
  { header: 'Units', right: true, cell: (r) => r.quantity },
  { header: 'Revenue', right: true, cell: (r) => formatMoney(r.revenue, r.currency) },
  {
    header: 'Last order',
    right: true,
    cell: (r) => (r.lastOrderAt ? formatDateTime(r.lastOrderAt) : '—'),
  },
];

export function CustomerReport() {
  const { query } = useReportFilters();
  return (
    <div className="space-y-6">
      <ReportFilters path="/reports/customers" />
      <p className="text-sm text-slate-500">
        Customers of the online store. Counter sales are not linked to a customer.
      </p>
      <ReportPages<CustomerSalesRowDto>
        key={JSON.stringify(query)}
        path="/reports/customers"
        query={query}
        columns={CUSTOMER_COLUMNS}
        rowKey={(r) => `${r.customerId}-${r.currency}`}
        empty="No customer orders in this period"
      />
    </div>
  );
}

const PAYMENT_COLUMNS: Column<PaymentReportDto['rows'][number]>[] = [
  { header: 'Channel', cell: (r) => CHANNELS[r.channel] },
  { header: 'Method', cell: (r) => humanize(r.method) },
  { header: 'Payments', right: true, cell: (r) => r.paymentCount },
  { header: 'Received', right: true, cell: (r) => formatMoney(r.received, r.currency) },
  { header: 'Refunded', right: true, cell: (r) => formatMoney(r.refunded, r.currency) },
  { header: 'Net', right: true, cell: (r) => formatMoney(r.net, r.currency) },
];

export function PaymentReport() {
  const { query } = useReportFilters();
  return (
    <div className="space-y-6">
      <ReportFilters path="/reports/payments" />
      <ReportResult<PaymentReportDto>
        path="/reports/payments"
        query={query}
        isEmpty={(r) => !r.rows.length}
        empty="No money received or refunded in this period"
      >
        {({ totals, rows }) => (
          <>
            {totals.map((t) => (
              <Stats
                key={t.currency}
                items={[
                  {
                    label: 'Received',
                    value: formatMoney(t.received, t.currency),
                    hint: `${groupDigits(t.paymentCount)} payments, including tax`,
                  },
                  {
                    label: 'Refunded',
                    value: formatMoney(t.refunded, t.currency),
                    hint: `${groupDigits(t.refundCount)} refunds`,
                  },
                  { label: 'Net', value: formatMoney(t.net, t.currency) },
                ]}
              />
            ))}
            <Card>
              <DataTable
                columns={PAYMENT_COLUMNS}
                rows={rows}
                rowKey={(r) => `${r.channel}-${r.method}-${r.currency}`}
              />
            </Card>
            <p className="text-sm text-slate-500">
              Money counts on the day it moved, so this differs from the sales of the same days, for
              example when customers pay on delivery.
            </p>
          </>
        )}
      </ReportResult>
    </div>
  );
}
