'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  POS_CASH_MOVEMENT_TYPES,
  type PosCashMovementType,
  type PosSessionSummaryDto,
} from '@zylvexa/contracts';
import { compareDecimal, formatMoney, subtractDecimal } from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  Select,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useIdempotentPost } from '@/hooks/use-idempotent-post';
import { errorMessage } from '@/lib/api-client';
import { humanize } from '@/lib/format';
import { AMOUNT_HINT, parseMoney } from '@/lib/money';
import { refreshPos } from './shared';

/** "Matches", "10.00 BDT missing" or "10.00 BDT too much" for counted − expected cash. */
export function cashDifferenceText(difference: string, currency: string): string {
  const sign = compareDecimal(difference, '0');
  if (sign === 0) return 'Matches';
  return sign < 0
    ? `${formatMoney(difference.replace('-', ''), currency)} missing`
    : `${formatMoney(difference, currency)} too much`;
}

const EMPTY = { type: 'CASH_OUT' as PosCashMovementType, amount: '', reason: '' };

/** Records cash put into or taken out of the drawer that is not a sale. */
export function CashMovementForm({ summary }: { summary: PosSessionSummaryDto }) {
  const { id, currency } = summary.session;
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const move = useIdempotentPost<PosSessionSummaryDto>(`/pos/sessions/${id}/cash-movements`, {
    onSuccess: () => setForm(EMPTY),
    onSettled: () => refreshPos(queryClient),
  });
  const parsed = parseMoney(form.amount, currency);
  const amount = parsed && compareDecimal(parsed, '0') > 0 ? parsed : null;
  const reason = form.reason.trim();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cash in or out</CardTitle>
        <CardDescription>For example change brought from the bank, or petty cash.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (amount && reason) move.submit({ type: form.type, amount, reason });
          }}
        >
          {move.error ? <ErrorState message={errorMessage(move.error)} /> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type" htmlFor="movementType">
              <Select
                id="movementType"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as PosCashMovementType })}
              >
                {POS_CASH_MOVEMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {humanize(t)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Amount"
              htmlFor="movementAmount"
              error={form.amount && !amount ? 'Use a number above 0, like 500.00' : undefined}
            >
              <Input
                id="movementAmount"
                inputMode="decimal"
                autoComplete="off"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Reason" htmlFor="movementReason">
            <Input
              id="movementReason"
              maxLength={200}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </Field>
          <Button type="submit" variant="outline" disabled={move.isPending || !amount || !reason}>
            {move.isPending ? 'Saving…' : `Record ${humanize(form.type).toLowerCase()}`}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/** Ends the session with the counted cash. A closed session cannot be opened again. */
export function CloseRegisterForm({ summary }: { summary: PosSessionSummaryDto }) {
  const { id, currency } = summary.session;
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ countedCash: '', note: '' });
  const close = useIdempotentPost<PosSessionSummaryDto>(`/pos/sessions/${id}/close`, {
    onSettled: () => refreshPos(queryClient),
  });
  const countedCash = parseMoney(form.countedCash, currency);
  const difference = countedCash && subtractDecimal(countedCash, summary.cash.expected);
  const matches = !difference || compareDecimal(difference, '0') === 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Close the register</CardTitle>
        <CardDescription>
          Count all the cash in the drawer, including the opening cash. This cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (countedCash) close.submit({ countedCash, note: form.note.trim() || undefined });
          }}
        >
          {close.error ? <ErrorState message={errorMessage(close.error)} /> : null}
          <Field
            label={`Counted cash (${currency})`}
            htmlFor="countedCash"
            error={form.countedCash && !countedCash ? AMOUNT_HINT : undefined}
          >
            <Input
              id="countedCash"
              inputMode="decimal"
              autoComplete="off"
              value={form.countedCash}
              onChange={(e) => setForm({ ...form, countedCash: e.target.value })}
            />
          </Field>
          {difference ? (
            <p
              role="status"
              className={matches ? 'text-sm text-emerald-700' : 'text-sm font-medium text-red-700'}
            >
              {matches
                ? 'The cash matches the expected amount.'
                : `${cashDifferenceText(difference, currency)}. Count again, or explain it in the note.`}
            </p>
          ) : null}
          <Field label="Note" htmlFor="closingNote">
            <Input
              id="closingNote"
              maxLength={500}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </Field>
          <Button
            type="submit"
            variant={matches ? 'default' : 'destructive'}
            disabled={close.isPending || !countedCash}
          >
            {close.isPending
              ? 'Closing…'
              : matches
                ? 'Close register'
                : 'Close with this difference'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
