'use client';

import { POS_PAYMENT_METHODS, type PosPaymentMethod } from '@zylvexa/contracts';
import {
  addDecimal,
  compareDecimal,
  formatMoney,
  roundMoney,
  subtractDecimal,
} from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Select,
} from '@zylvexa/ui';
import { useState } from 'react';
import { humanize } from '@/lib/format';
import { parseMoney } from '@/lib/money';
import { type SaleBody } from './cart-store';

interface PaymentRow {
  method: PosPaymentMethod;
  amount: string;
  reference: string;
}

const MAX_PAYMENTS = 10;
const isPositive = (value: string) => compareDecimal(value, '0') > 0;

/** Same rules as the API: card and mobile payments are exact, only cash can be more than is due. */
function settle(total: string, rows: PaymentRow[], currency: string) {
  let exact = '0';
  let cash = '0';
  let complete = true;
  for (const row of rows) {
    const amount = parseMoney(row.amount, currency);
    if (!amount || !isPositive(amount)) complete = false;
    else if (row.method === 'CASH') cash = addDecimal(cash, amount);
    else exact = addDecimal(exact, amount);
  }
  const afterExact = subtractDecimal(total, exact);
  const due = subtractDecimal(afterExact, cash);
  const problem = !complete
    ? 'Enter an amount above 0 for each payment.'
    : isPositive(subtractDecimal(exact, total))
      ? 'Card and mobile payments cannot be more than the total.'
      : isPositive(cash) && !isPositive(afterExact)
        ? 'The cash payment is not needed. Remove it.'
        : isPositive(due)
          ? `${formatMoney(due, currency)} still to pay.`
          : undefined;
  return {
    problem,
    due: isPositive(due) ? due : null,
    change: !problem && compareDecimal(due, '0') < 0 ? due.replace('-', '') : null,
  };
}

export function PaymentPanel({
  total,
  currency,
  busy,
  onPay,
  onBack,
}: {
  total: string;
  currency: string;
  busy: boolean;
  onPay: (input: Pick<SaleBody, 'payments' | 'note'>) => void;
  onBack: () => void;
}) {
  const [rows, setRows] = useState<PaymentRow[]>(
    isPositive(total) ? [{ method: 'CASH', amount: total, reference: '' }] : [],
  );
  const [note, setNote] = useState('');
  const { problem, due, change } = settle(total, rows, currency);
  const hasCash = rows.some((r) => r.method === 'CASH');
  const setRow = (index: number, patch: Partial<PaymentRow>) =>
    setRows((all) => all.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  const submit = () =>
    onPay({
      note: note.trim() || undefined,
      payments: rows.map((r) => ({
        method: r.method,
        amount: r.amount.trim(),
        reference: (r.method !== 'CASH' && r.reference.trim()) || undefined,
      })),
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payment</CardTitle>
        <p className="text-2xl font-semibold tabular-nums">{formatMoney(total, currency)}</p>
      </CardHeader>
      {/* Not a form: a barcode scanned into the amount would press Enter and complete the sale. */}
      <CardContent className="space-y-4">
        {rows.map((row, i) => (
          <fieldset key={i} disabled={busy} className="space-y-2 rounded-md bg-slate-50 p-3">
            <legend className="sr-only">Payment {i + 1}</legend>
            <div className="flex gap-2">
              <Select
                aria-label={`Payment ${i + 1} method`}
                className="w-28 shrink-0"
                value={row.method}
                onChange={(e) => setRow(i, { method: e.target.value as PosPaymentMethod })}
              >
                {POS_PAYMENT_METHODS.map((m) => (
                  <option
                    key={m}
                    value={m}
                    disabled={m === 'CASH' && hasCash && row.method !== 'CASH'}
                  >
                    {humanize(m)}
                  </option>
                ))}
              </Select>
              <Input
                aria-label={row.method === 'CASH' ? 'Cash received' : `Payment ${i + 1} amount`}
                autoFocus
                inputMode="decimal"
                autoComplete="off"
                className="text-right tabular-nums"
                value={row.amount}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setRow(i, { amount: e.target.value })}
              />
              {rows.length > 1 ? (
                <Button
                  size="icon"
                  variant="ghost"
                  className="shrink-0"
                  aria-label={`Remove payment ${i + 1}`}
                  onClick={() => setRows((all) => all.filter((_, index) => index !== i))}
                >
                  ×
                </Button>
              ) : null}
            </div>
            {row.method === 'CASH' ? null : (
              <Input
                aria-label={`Payment ${i + 1} reference`}
                placeholder="Transaction no. (optional)"
                maxLength={100}
                value={row.reference}
                onChange={(e) => setRow(i, { reference: e.target.value })}
              />
            )}
          </fieldset>
        ))}
        {due && rows.length < MAX_PAYMENTS ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              setRows((all) => [
                ...all,
                {
                  method: hasCash ? 'CARD' : 'CASH',
                  amount: roundMoney(due, currency),
                  reference: '',
                },
              ])
            }
          >
            Split: add another payment
          </Button>
        ) : null}
        <div role="status">
          {problem ? (
            <p className="text-sm text-red-700">{problem}</p>
          ) : (
            <p className="flex items-baseline justify-between text-lg font-semibold">
              <span>Change</span>
              <span className="tabular-nums">{formatMoney(change ?? '0', currency)}</span>
            </p>
          )}
        </div>
        <Field label="Note on the receipt" htmlFor="saleNote">
          <Input
            id="saleNote"
            maxLength={500}
            disabled={busy}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <Button size="lg" className="w-full" disabled={busy || !!problem} onClick={submit}>
          {busy ? 'Saving…' : 'Complete sale'}
        </Button>
        <Button variant="ghost" className="w-full" disabled={busy} onClick={onBack}>
          Back to cart
        </Button>
      </CardContent>
    </Card>
  );
}
