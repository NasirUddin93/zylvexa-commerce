'use client';

import { useQuery } from '@tanstack/react-query';
import { type SubscriptionInvoiceDto } from '@zylvexa/contracts';
import { compareDecimal, formatMoney } from '@zylvexa/shared-utils';
import { Badge, Button, buttonVariants, ErrorState, LoadingState } from '@zylvexa/ui';
import Link from 'next/link';
import { use } from 'react';
import { Detail } from '@/components/detail';
import { PageHeader } from '@/components/page-header';
import { formatDay, PER } from '@/features/subscription/shared';
import { api, errorMessage } from '@/lib/api-client';

export default function SubscriptionInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const query = useQuery({
    queryKey: ['subscription', 'invoice', id],
    queryFn: () => api.get<SubscriptionInvoiceDto>(`/subscription/invoices/${id}`),
  });
  if (query.isLoading) return <LoadingState />;
  if (query.error || !query.data) return <ErrorState message={errorMessage(query.error)} />;
  const i = query.data;
  const money = (amount: string) => formatMoney(amount, i.currency);
  const period = i.periodStart && i.periodEnd && [i.periodStart, i.periodEnd].map(formatDay);
  return (
    <>
      <PageHeader
        title={`Invoice ${i.number}`}
        actions={
          <>
            <Link className={buttonVariants({ variant: 'outline' })} href="/subscription">
              Back to Subscription
            </Link>
            <Button onClick={() => window.print()}>Print</Button>
          </>
        }
      />
      <article className="max-w-2xl space-y-6 rounded-lg border border-slate-200 bg-white p-6 text-sm print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="text-lg font-bold">Zylvexa Commerce</p>
            <p>Invoice {i.number}</p>
          </div>
          <Badge variant={i.status === 'PAID' ? 'success' : 'warning'}>
            {{ PAID: 'Paid', OPEN: 'Open', VOID: 'Replaced' }[i.status]}
          </Badge>
        </header>
        <dl className="grid grid-cols-2 gap-4">
          <Detail label="Billed to">
            <span className="whitespace-pre-line break-words">{i.billedTo ?? '—'}</span>
          </Detail>
          <div className="space-y-4">
            <Detail label="Date">{formatDay(i.createdAt)}</Detail>
            <Detail label={i.paidAt ? 'Paid on' : 'Due on'}>
              {formatDay(i.paidAt ?? i.dueAt)}
            </Detail>
          </div>
        </dl>
        <table className="w-full">
          <tbody className="[&_td]:border-t [&_td]:border-slate-200 [&_td]:py-2">
            <tr>
              <td>
                {i.planName} plan, one {PER[i.interval]}
                {period ? (
                  <span className="block text-slate-500">{period.join(' to ')}</span>
                ) : null}
              </td>
              <td className="text-right tabular-nums">{money(i.price)}</td>
            </tr>
            {compareDecimal(i.credit, '0') > 0 ? (
              <tr>
                <td>Left of the earlier period</td>
                <td className="text-right tabular-nums">−{money(i.credit)}</td>
              </tr>
            ) : null}
            <tr className="font-bold">
              <td>Total</td>
              <td className="text-right tabular-nums">{money(i.total)}</td>
            </tr>
          </tbody>
        </table>
      </article>
    </>
  );
}
