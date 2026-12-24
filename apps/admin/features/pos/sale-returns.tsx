'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PERMISSIONS,
  POS_PAYMENT_METHODS,
  POS_RETURN_REASONS,
  type PosPaymentMethod,
  type PosReceiptDto,
  type PosReturnReason,
  type PosSaleDto,
  type PosSessionDto,
} from '@zylvexa/contracts';
import { addDecimal, formatMoney, returnedAmounts, roundMoney } from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Select,
} from '@zylvexa/ui';
import { useState } from 'react';
import { FormCard } from '@/components/form-card';
import { useIdempotentPost } from '@/hooks/use-idempotent-post';
import { useCan, useMe } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';
import { formatDateTime, humanize } from '@/lib/format';
import { refreshPos } from './shared';

/** Goods of one sale that came back, and the form to take back more. Never printed. */
export function SaleReturns({ saleId }: { saleId: string }) {
  const canRefund = useCan()(PERMISSIONS.POS_REFUND);
  const [open, setOpen] = useState(false);
  // The same data as the receipt next to it.
  const query = useQuery({
    queryKey: ['pos', 'receipt', saleId],
    queryFn: () => api.get<PosReceiptDto>(`/pos/sales/${saleId}/receipt`),
  });
  if (!query.data) return null;
  const { sale } = query.data;
  const canReturn = canRefund && sale.items.some((i) => i.quantity > i.returnedQuantity);
  if (!canReturn && !sale.returns.length) return null;
  const names = new Map(
    sale.items.map((i) => [i.variantId, `${i.productName} · ${i.variantName}`]),
  );

  if (open && canReturn) return <ReturnForm sale={sale} onDone={() => setOpen(false)} />;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Returns</CardTitle>
        {canReturn ? (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            Take goods back
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {sale.returns.map((r) => (
          <section key={r.id} className="space-y-1">
            <h3 className="font-semibold">
              {r.number}{' '}
              <span className="font-normal text-slate-500">
                {humanize(r.reason)} · {formatDateTime(r.createdAt)} · {r.createdByName}
              </span>
            </h3>
            <ul>
              {r.items.map((i) => (
                <li key={i.variantId}>
                  {i.restocked + i.discarded} × {names.get(i.variantId)}
                  <span className="text-slate-500">
                    {' '}
                    — {i.restocked} back in stock, {i.discarded} not sellable
                  </span>
                </li>
              ))}
            </ul>
            <p>
              {formatMoney(r.total, sale.currency)} given back: {humanize(r.refundMethod)}
              {r.refundReference ? ` (${r.refundReference})` : ''}
            </p>
            {r.note ? <p className="break-words text-slate-500">Note: {r.note}</p> : null}
          </section>
        ))}
        {!sale.returns.length ? <p className="text-slate-500">Nothing was returned.</p> : null}
      </CardContent>
    </Card>
  );
}

const count = (value: string | undefined) => Number(value || 0);

function ReturnForm({ sale, onDone }: { sale: PosSaleDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [good, setGood] = useState<Record<string, string>>({});
  const [bad, setBad] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<PosReturnReason | ''>('');
  const [method, setMethod] = useState<PosPaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [chosen, setChosen] = useState('');
  const sessions = useQuery({
    queryKey: ['pos', 'sessions', 'open'],
    queryFn: () => api.get<PosSessionDto[]>('/pos/sessions', { status: 'OPEN', pageSize: 100 }),
  });
  const post = useIdempotentPost<PosSaleDto>(`/pos/sales/${sale.id}/returns`, {
    onSuccess: onDone,
    onSettled: () => refreshPos(queryClient),
  });

  if (sessions.isLoading) return <LoadingState />;
  if (sessions.error) return <ErrorState message={errorMessage(sessions.error)} />;
  const drawers = sessions.data?.filter((s) => s.currency === sale.currency) ?? [];
  const sessionId =
    chosen || (drawers.find((s) => s.cashierId === me?.user.id) ?? drawers[0])?.id || '';

  const lines = sale.items
    .filter((i) => i.quantity > i.returnedQuantity)
    .map((item) => {
      const restock = count(good[item.variantId]);
      const discard = count(bad[item.variantId]);
      const left = item.quantity - item.returnedQuantity;
      const valid =
        [restock, discard].every((n) => Number.isInteger(n) && n >= 0) && restock + discard <= left;
      return { item, restock, discard, left, valid };
    });
  const valid = lines.every((l) => l.valid);
  const back = valid ? lines.filter((l) => l.restock + l.discard > 0) : [];
  const total = roundMoney(
    back.reduce(
      (sum, { item, restock, discard }) =>
        addDecimal(
          sum,
          returnedAmounts(item, item.returnedQuantity, restock + discard, sale.currency).total,
        ),
      '0',
    ),
    sale.currency,
  );

  return (
    <FormCard
      title="Take goods back"
      description="Inspect every product first. Only what you put under “Back into stock” can be sold again. This cannot be undone."
      error={post.error}
      submitLabel={`Give back ${formatMoney(total, sale.currency)}`}
      isPending={post.isPending}
      disabled={!back.length || !reason || !sessionId}
      onSubmit={() =>
        post.submit({
          sessionId,
          expectedTotal: total,
          reason,
          refundMethod: method,
          refundReference: (method !== 'CASH' && reference.trim()) || undefined,
          note: note.trim() || undefined,
          items: back.map(({ item, restock, discard }) => ({
            variantId: item.variantId,
            restock,
            discard,
          })),
        })
      }
      onCancel={onDone}
    >
      <div className="space-y-4 md:col-span-3">
        {lines.map(({ item, left, valid: ok }) => (
          <fieldset key={item.variantId} className="space-y-2">
            <legend className="text-sm font-medium">
              {item.productName} · {item.variantName} (up to {left})
            </legend>
            <div className="grid grid-cols-2 gap-3 sm:max-w-md">
              {(
                [
                  ['good', 'Back into stock', good, setGood],
                  ['bad', 'Not sellable', bad, setBad],
                ] as const
              ).map(([key, label, values, set]) => (
                <Field key={key} label={label} htmlFor={`${key}-${item.variantId}`}>
                  <Input
                    id={`${key}-${item.variantId}`}
                    type="number"
                    min={0}
                    max={left}
                    placeholder="0"
                    value={values[item.variantId] ?? ''}
                    onChange={(e) => set({ ...values, [item.variantId]: e.target.value })}
                  />
                </Field>
              ))}
            </div>
            {ok ? null : (
              <p role="alert" className="text-sm text-red-700">
                Use whole numbers, together at most {left}
              </p>
            )}
          </fieldset>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 md:col-span-3">
        <Field label="Reason" htmlFor="return-reason">
          <Select
            id="return-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value as PosReturnReason)}
          >
            <option value="">Select…</option>
            {POS_RETURN_REASONS.map((r) => (
              <option key={r} value={r}>
                {humanize(r)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Money goes back by" htmlFor="return-method">
          <Select
            id="return-method"
            value={method}
            onChange={(e) => setMethod(e.target.value as PosPaymentMethod)}
          >
            {POS_PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {humanize(m)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={method === 'CASH' ? 'From the drawer of' : 'Recorded in the session of'}
          htmlFor="return-session"
          error={drawers.length ? undefined : 'Open a register first'}
        >
          <Select
            id="return-session"
            value={sessionId}
            disabled={!drawers.length}
            onChange={(e) => setChosen(e.target.value)}
          >
            {drawers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.cashierName} · {s.terminalName} · {s.warehouseName}
              </option>
            ))}
          </Select>
        </Field>
        {method === 'CASH' ? null : (
          <Field label="Slip or transaction number" htmlFor="return-reference">
            <Input
              id="return-reference"
              maxLength={100}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </Field>
        )}
        <Field label="Internal note (optional)" htmlFor="return-note">
          <Input
            id="return-note"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>
    </FormCard>
  );
}
