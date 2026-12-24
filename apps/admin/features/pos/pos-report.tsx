'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { POS_PAYMENT_METHODS, type PosSalesReportDto, type WarehouseDto } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Select,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import { useState } from 'react';
import { DateRangeFields, useDateRange } from '@/components/date-range';
import { api, errorMessage } from '@/lib/api-client';
import { humanize } from '@/lib/format';
import { cashDifferenceText } from './session-forms';

/** Sales by payment method, and how well the drawers matched when registers were closed. */
export function PosReport() {
  const range = useDateRange();
  const [warehouseId, setWarehouseId] = useState('');
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  const report = useQuery({
    queryKey: ['pos', 'report', range.query, warehouseId],
    queryFn: () =>
      api.get<PosSalesReportDto>('/reports/pos/summary', { ...range.query, warehouseId }),
    enabled: range.valid,
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <DateRangeFields range={range}>
        <Field label="Warehouse" htmlFor="report-warehouse">
          <Select
            id="report-warehouse"
            className="w-52"
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
          >
            <option value="">All warehouses</option>
            {warehouses.data?.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
        </Field>
      </DateRangeFields>
      {!range.valid ? null : report.isLoading ? (
        <LoadingState />
      ) : report.error || !report.data ? (
        <ErrorState message={errorMessage(report.error)} />
      ) : !report.data.totals.length && !report.data.closures.length ? (
        <EmptyState title="No sales or closed registers in this period" />
      ) : (
        <>
          {report.data.totals.map((t) => (
            <div key={t.currency} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: `Total (${t.saleCount} ${t.saleCount === 1 ? 'sale' : 'sales'})`,
                    value: t.total,
                  },
                  { label: 'Subtotal', value: t.subtotal },
                  { label: 'Discounts', value: t.discountTotal },
                  { label: 'Tax', value: t.taxTotal },
                  ...(t.returns.returnCount
                    ? [
                        {
                          label: `Given back (${t.returns.returnCount} ${t.returns.returnCount === 1 ? 'return' : 'returns'})`,
                          value: t.returns.total,
                        },
                      ]
                    : []),
                ].map((s) => (
                  <Card key={s.label}>
                    <CardContent className="pt-5">
                      <p className="text-sm text-slate-500">{s.label}</p>
                      <p className="text-xl font-semibold tabular-nums">
                        {formatMoney(s.value, t.currency)}
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <Card>
                <CardHeader>
                  <CardTitle>By payment method</CardTitle>
                </CardHeader>
                <Table>
                  <THead>
                    <TR>
                      <TH>Method</TH>
                      <TH className="text-right">Payments</TH>
                      <TH className="text-right">Received</TH>
                      <TH className="text-right">Given back</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {POS_PAYMENT_METHODS.map((method) => {
                      const paid = t.payments.find((p) => p.method === method);
                      const back = t.returns.refunds.find((r) => r.method === method);
                      return paid || back ? (
                        <TR key={method}>
                          <TD className="font-medium">{humanize(method)}</TD>
                          <TD className="text-right tabular-nums">{paid?.count ?? 0}</TD>
                          <TD className="whitespace-nowrap text-right tabular-nums">
                            {formatMoney(paid?.amount ?? '0', t.currency)}
                          </TD>
                          <TD className="whitespace-nowrap text-right tabular-nums">
                            {formatMoney(back?.amount ?? '0', t.currency)}
                          </TD>
                        </TR>
                      ) : null;
                    })}
                  </TBody>
                </Table>
              </Card>
            </div>
          ))}
          {report.data.closures.map((c) => (
            <Card key={c.currency}>
              <CardContent className="pt-5">
                <p className="text-sm text-slate-500">
                  Cash count of {c.sessionCount} closed{' '}
                  {c.sessionCount === 1 ? 'session' : 'sessions'}
                </p>
                <p className="text-xl font-semibold tabular-nums">
                  {cashDifferenceText(c.cashDifference, c.currency)}
                </p>
              </CardContent>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
