'use client';

import { useQuery } from '@tanstack/react-query';
import { type PosSessionSummaryDto } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  buttonVariants,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingState,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Detail } from '@/components/detail';
import { PageHeader } from '@/components/page-header';
import { SaleList, SessionStatusBadge } from '@/features/pos/pos-lists';
import {
  CashMovementForm,
  cashDifferenceText,
  CloseRegisterForm,
} from '@/features/pos/session-forms';
import { useMe } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';
import { formatDateTime, humanize } from '@/lib/format';

export default function PosSessionPage() {
  const { id } = useParams<{ id: string }>();
  const { data: me } = useMe();
  const query = useQuery({
    queryKey: ['pos', 'session', id],
    queryFn: () => api.get<PosSessionSummaryDto>(`/pos/sessions/${id}`),
  });
  if (query.isLoading) return <LoadingState />;
  if (query.error || !query.data) return <ErrorState message={errorMessage(query.error)} />;
  const { session: s, sales, payments, returns, cash, cashMovements } = query.data;
  const money = (value: string) => formatMoney(value, s.currency);
  const isOpen = s.status === 'OPEN';

  return (
    <>
      <PageHeader
        title={`Session ${s.number}`}
        description={`${s.cashierName} · ${s.terminalName} (${s.terminalCode}) · ${s.warehouseName}`}
        actions={
          <Link
            className={buttonVariants({
              variant: isOpen && s.cashierId === me?.user.id ? 'default' : 'outline',
            })}
            href="/pos"
          >
            {isOpen && s.cashierId === me?.user.id ? 'Back to selling' : 'Back to POS'}
          </Link>
        }
      />
      <div className="mb-6 grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Cash drawer</CardTitle>
            <SessionStatusBadge status={s.status} />
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Detail label="Opening cash">{money(cash.opening)}</Detail>
              <Detail label="Cash sales">{money(cash.sales)}</Detail>
              <Detail label="Cash given back">{money(cash.refunds)}</Detail>
              <Detail label="Cash in">{money(cash.cashIn)}</Detail>
              <Detail label="Cash out">{money(cash.cashOut)}</Detail>
              <Detail label="Expected in the drawer">
                <strong>{money(cash.expected)}</strong>
              </Detail>
              {s.countedCash !== null && s.cashDifference !== null ? (
                <>
                  <Detail label="Counted">{money(s.countedCash)}</Detail>
                  <Detail label="Difference">
                    <strong>{cashDifferenceText(s.cashDifference, s.currency)}</strong>
                  </Detail>
                </>
              ) : null}
              <Detail label="Opened">{formatDateTime(s.openedAt)}</Detail>
              {s.closedAt ? <Detail label="Closed">{formatDateTime(s.closedAt)}</Detail> : null}
            </dl>
            {s.closingNote ? (
              <p className="mt-4 text-sm text-slate-600">Note: {s.closingNote}</p>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              {sales.saleCount} {sales.saleCount === 1 ? 'sale' : 'sales'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Detail label="Subtotal">{money(sales.subtotal)}</Detail>
              <Detail label="Discounts">{money(sales.discountTotal)}</Detail>
              <Detail label="Tax">{money(sales.taxTotal)}</Detail>
              <Detail label="Total">
                <strong>{money(sales.total)}</strong>
              </Detail>
              {payments.map((p) => (
                <Detail key={p.method} label={`${humanize(p.method)} (${p.count})`}>
                  {money(p.amount)}
                </Detail>
              ))}
              {returns.refunds.map((r) => (
                <Detail key={r.method} label={`Returns, ${humanize(r.method)} (${r.count})`}>
                  −{money(r.amount)}
                </Detail>
              ))}
            </dl>
          </CardContent>
        </Card>
        {isOpen ? (
          <>
            <CashMovementForm summary={query.data} />
            <CloseRegisterForm summary={query.data} />
          </>
        ) : null}
      </div>
      {cashMovements.length ? (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Cash in and out</CardTitle>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>When</TH>
                <TH>Type</TH>
                <TH>Reason</TH>
                <TH className="text-right">Amount</TH>
              </TR>
            </THead>
            <TBody>
              {cashMovements.map((m) => (
                <TR key={m.id}>
                  <TD className="whitespace-nowrap">{formatDateTime(m.createdAt)}</TD>
                  <TD>{humanize(m.type)}</TD>
                  <TD>{m.reason}</TD>
                  <TD className="whitespace-nowrap text-right tabular-nums">{money(m.amount)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}
      <SaleList sessionId={id} />
    </>
  );
}
