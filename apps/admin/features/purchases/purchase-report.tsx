'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  type PurchaseProductReportRowDto,
  type PurchaseSummaryReportDto,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api-client';

/** YYYY-MM-DD in the browser's time zone. */
function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight at the start of the day, moved by `addDays`. */
function startOfDay(date: string, addDays = 0): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + addDays);
}

export function PurchaseReport() {
  const [range, setRange] = useState(() => {
    const now = new Date();
    return {
      from: localDate(new Date(now.getFullYear(), now.getMonth(), 1)),
      to: localDate(now),
    };
  });
  const valid = !!range.from && !!range.to && range.from <= range.to;
  const report = useQuery({
    queryKey: ['purchases', 'report', range],
    queryFn: async () => {
      // The API's end is exclusive, so the last day is included by ending at the next midnight.
      const q = {
        from: startOfDay(range.from).toISOString(),
        to: startOfDay(range.to, 1).toISOString(),
      };
      const [summary, products] = await Promise.all([
        api.get<PurchaseSummaryReportDto>('/reports/purchases/summary', q),
        api.get<PurchaseProductReportRowDto[]>('/reports/purchases/by-product', q),
      ]);
      return { summary, products };
    },
    enabled: valid,
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-4">
        {(['from', 'to'] as const).map((k) => (
          <Field key={k} label={k === 'from' ? 'From' : 'To'} htmlFor={`report-${k}`}>
            <Input
              id={`report-${k}`}
              type="date"
              value={range[k]}
              onChange={(e) => setRange((r) => ({ ...r, [k]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
      {!valid ? (
        <ErrorState message="Choose a start date that is not after the end date." />
      ) : report.isLoading ? (
        <LoadingState />
      ) : report.error || !report.data ? (
        <ErrorState message={errorMessage(report.error)} />
      ) : !report.data.summary.totals.length ? (
        <EmptyState title="No goods received or returned in this period" />
      ) : (
        <>
          {report.data.summary.totals.map((t) => (
            <div key={t.currency} className="grid gap-4 md:grid-cols-3">
              {[
                { label: `Received (${t.receiptCount} receipts)`, value: t.received },
                { label: `Returned (${t.returnCount} returns)`, value: t.returned },
                { label: 'Net purchases', value: t.net },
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
          ))}
          <Card>
            <CardHeader>
              <CardTitle>By supplier</CardTitle>
              <CardDescription>Including tax</CardDescription>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Supplier</TH>
                  <TH className="text-right">Received</TH>
                  <TH className="text-right">Returned</TH>
                  <TH className="text-right">Net</TH>
                </TR>
              </THead>
              <TBody>
                {report.data.summary.bySupplier.map((s) => (
                  <TR key={`${s.supplierId}-${s.currency}`}>
                    <TD className="font-medium">{s.supplierName}</TD>
                    {[s.received, s.returned, s.net].map((v, i) => (
                      <TD key={i} className="whitespace-nowrap text-right tabular-nums">
                        {formatMoney(v, s.currency)}
                      </TD>
                    ))}
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>By product</CardTitle>
              <CardDescription>Cost excluding tax</CardDescription>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Product</TH>
                  <TH>SKU</TH>
                  <TH className="text-right">Received</TH>
                  <TH className="text-right">Returned</TH>
                  <TH className="text-right">Net quantity</TH>
                  <TH className="text-right">Net cost</TH>
                </TR>
              </THead>
              <TBody>
                {report.data.products.map((p) => (
                  <TR key={`${p.variantId}-${p.currency}`}>
                    <TD className="font-medium">{p.name}</TD>
                    <TD className="font-mono text-xs">{p.sku}</TD>
                    <TD className="text-right tabular-nums">{p.receivedQuantity}</TD>
                    <TD className="text-right tabular-nums">{p.returnedQuantity}</TD>
                    <TD className="text-right tabular-nums">{p.netQuantity}</TD>
                    <TD className="whitespace-nowrap text-right tabular-nums">
                      {formatMoney(p.netCost, p.currency)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}
