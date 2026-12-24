'use client';

import { useQuery } from '@tanstack/react-query';
import { type PosReceiptDto } from '@zylvexa/contracts';
import { compareDecimal, formatMoney } from '@zylvexa/shared-utils';
import { ErrorState, LoadingState } from '@zylvexa/ui';
import { type ReactNode } from 'react';
import { api, errorMessage } from '@/lib/api-client';
import { humanize } from '@/lib/format';

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="whitespace-nowrap tabular-nums">{children}</span>
    </div>
  );
}

/** Sized for an 80 mm receipt printer. Everything else on the page is hidden when printing. */
export function Receipt({ saleId }: { saleId: string }) {
  const query = useQuery({
    queryKey: ['pos', 'receipt', saleId],
    queryFn: () => api.get<PosReceiptDto>(`/pos/sales/${saleId}/receipt`),
  });
  if (query.isLoading) return <LoadingState label="Loading the receipt…" />;
  if (query.error || !query.data) return <ErrorState message={errorMessage(query.error)} />;
  const { business, branch, sale: s } = query.data;
  const money = (value: string) => formatMoney(value, s.currency);
  const date = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: business.timezone,
    });
  const names = new Map(s.items.map((i) => [i.variantId, `${i.productName} · ${i.variantName}`]));
  const isSet = (value: string) => compareDecimal(value, '0') !== 0;

  return (
    <article
      aria-label={`Receipt ${s.number}`}
      className="w-[72mm] space-y-3 rounded-md border border-slate-200 bg-white p-4 text-xs text-black print:border-0 print:p-0"
    >
      <header className="text-center">
        <p className="text-sm font-bold">{business.name}</p>
        <p>{branch.name}</p>
        {branch.address ? <p>{branch.address}</p> : null}
        {branch.phone ? <p>{branch.phone}</p> : null}
      </header>
      <div className="border-t border-dashed border-slate-400 pt-2">
        <Row label="Receipt">{s.number}</Row>
        <Row label="Date">{date(s.createdAt)}</Row>
        <Row label="Cashier">{s.cashierName}</Row>
      </div>
      <ul className="space-y-1.5 border-t border-dashed border-slate-400 pt-2">
        {s.items.map((i) => (
          <li key={i.variantId} className="break-inside-avoid">
            <p className="font-medium">
              {i.productName} · {i.variantName}
            </p>
            <Row label={`${i.quantity} × ${money(i.unitPrice)}`}>{money(i.subtotal)}</Row>
            {isSet(i.discountTotal) ? <Row label="Discount">−{money(i.discountTotal)}</Row> : null}
          </li>
        ))}
      </ul>
      <div className="border-t border-dashed border-slate-400 pt-2">
        <Row label="Subtotal">{money(s.subtotal)}</Row>
        {isSet(s.discountTotal) ? <Row label="Discount">−{money(s.discountTotal)}</Row> : null}
        <Row label="Tax">{money(s.taxTotal)}</Row>
        <div className="text-sm font-bold">
          <Row label="Total">{money(s.total)}</Row>
        </div>
      </div>
      <div className="border-t border-dashed border-slate-400 pt-2">
        {s.payments.map((p, i) => (
          <Row key={i} label={humanize(p.method) + (p.reference ? ` (${p.reference})` : '')}>
            {money(p.tendered)}
          </Row>
        ))}
        {isSet(s.changeDue) ? <Row label="Change">{money(s.changeDue)}</Row> : null}
      </div>
      {s.returns.map((r) => (
        <div key={r.id} className="border-t border-dashed border-slate-400 pt-2">
          <p className="font-bold">Returned · {r.number}</p>
          <Row label="Date">{date(r.createdAt)}</Row>
          {r.items.map((i) => (
            <Row
              key={i.variantId}
              label={`${i.restocked + i.discarded} × ${names.get(i.variantId) ?? ''}`}
            >
              −{money(i.total)}
            </Row>
          ))}
          <Row label={`Given back: ${humanize(r.refundMethod)}`}>{money(r.total)}</Row>
        </div>
      ))}
      {s.note ? <p className="border-t border-dashed border-slate-400 pt-2">{s.note}</p> : null}
      <p className="text-center">Thank you!</p>
    </article>
  );
}
