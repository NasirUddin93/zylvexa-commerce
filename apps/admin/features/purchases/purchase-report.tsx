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
  LoadingState,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import { DateRangeFields, useDateRange } from '@/components/date-range';
import { api, errorMessage } from '@/lib/api-client';

/** `range` shares the period with other reports. */
export function PurchaseReport({ range: shared }: { range?: ReturnType<typeof useDateRange> }) {
  const own = useDateRange();
  const range = shared ?? own;
  const report = useQuery({
    queryKey: ['purchases', 'report', range.query],
    queryFn: async () => {
      const [summary, products] = await Promise.all([
        api.get<PurchaseSummaryReportDto>('/reports/purchases/summary', range.query),
        api.get<PurchaseProductReportRowDto[]>('/reports/purchases/by-product', range.query),
      ]);
      return { summary, products };
    },
    enabled: range.valid,
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <DateRangeFields range={range} />
      {!range.valid ? null : report.isLoading ? (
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
