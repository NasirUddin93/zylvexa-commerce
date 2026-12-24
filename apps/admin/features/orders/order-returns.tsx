'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  ORDER_RETURN_REASONS,
  type OrderDto,
  type OrderReturnDto,
  type OrderReturnReason,
  PERMISSIONS,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  Select,
} from '@zylvexa/ui';
import { type ReactNode, useState } from 'react';
import { useIdempotentPost } from '@/hooks/use-idempotent-post';
import { useCan } from '@/hooks/use-me';
import { errorMessage } from '@/lib/api-client';
import { formatDateTime, humanize } from '@/lib/format';
import { refreshOrders, ReturnBadge } from './shared';

type Counts = Record<string, string>;
const count = (value: string | undefined) => Number(value || 0);

/** Goods of one order that come back, from the request to the inspection. */
export function OrderReturns({ order }: { order: OrderDto }) {
  const canManage = useCan()(PERMISSIONS.ORDERS_MANAGE);
  const [adding, setAdding] = useState(false);
  const canAdd = canManage && order.returnable.length > 0;
  if (!order.returns.length && !canAdd) return null;
  return (
    <Card className="mb-6">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Returns</CardTitle>
          {canAdd && !adding ? (
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              {order.status === 'FAILED' ? 'Parcel is back' : 'New return'}
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {adding && canAdd ? <NewReturn order={order} onClose={() => setAdding(false)} /> : null}
        {order.returns.map((r) => (
          <Return key={r.id} order={order} r={r} canManage={canManage} />
        ))}
        {!order.returns.length && !adding ? (
          <p className="text-sm text-slate-500">
            {order.status === 'FAILED'
              ? 'When the parcel is back, record it here to put the products into stock again.'
              : 'Nothing was returned.'}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Return({
  order,
  r,
  canManage,
}: {
  order: OrderDto;
  r: OrderReturnDto;
  canManage: boolean;
}) {
  const received = r.status === 'RECEIVED';
  return (
    <section className="space-y-3 border-t border-slate-100 pt-4 first:border-0 first:pt-0">
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        {r.number} <ReturnBadge status={r.status} />
        <span className="font-normal text-slate-500">
          {humanize(r.reason)} · {formatDateTime(r.createdAt)}
        </span>
      </h3>
      <ul className="space-y-1 text-sm">
        {r.items.map((i) => (
          <li key={i.variantId}>
            {i.quantity} × {i.productName} · {i.variantName}
            {received ? (
              <span className="text-slate-500">
                {' '}
                — {i.restocked} back in stock, {i.discarded} not sellable
                {i.quantity > i.restocked + i.discarded
                  ? `, ${i.quantity - i.restocked - i.discarded} missing`
                  : ''}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {r.note ? (
        <p className="break-words text-sm">
          <span className="text-slate-500">{r.byCustomer ? 'Customer: ' : 'Internal note: '}</span>
          {r.note}
        </p>
      ) : null}
      {r.reply ? (
        <p className="break-words text-sm">
          <span className="text-slate-500">Your answer: </span>
          {r.reply}
        </p>
      ) : null}
      {received ? (
        <p className="text-sm text-slate-500">
          {order.paymentStatus === 'UNPAID'
            ? `These goods cost ${formatMoney(r.value, order.currency)}. The order is not paid, so there is nothing to refund yet.`
            : `The customer paid ${formatMoney(r.value, order.currency)} for these goods. Money goes back only when you refund it under Payments.`}
        </p>
      ) : null}
      {canManage && r.status === 'REQUESTED' ? <Decide order={order} r={r} /> : null}
      {canManage && r.status === 'APPROVED' ? <Receive order={order} r={r} /> : null}
    </section>
  );
}

function useReturnPost(order: OrderDto, path: string, onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useIdempotentPost<OrderDto>(`/orders/${order.id}/returns${path}`, {
    onSuccess,
    onSettled: () => refreshOrders(queryClient),
  });
}

function Decide({ order, r }: { order: OrderDto; r: OrderReturnDto }) {
  const [reply, setReply] = useState('');
  const post = useReturnPost(order, `/${r.id}/decision`);
  const decide = (approved: boolean) =>
    post.submit({ approved, ...(reply.trim() ? { reply: reply.trim() } : {}) });
  return (
    <div className="max-w-xl space-y-3">
      {post.error ? <ErrorState message={errorMessage(post.error)} /> : null}
      <Field label="Message to the customer (optional)" htmlFor={`reply-${r.id}`}>
        <Input
          id={`reply-${r.id}`}
          maxLength={500}
          placeholder="Where to send the goods, or why not"
          value={reply}
          onChange={(e) => setReply(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button disabled={post.isPending} onClick={() => decide(true)}>
          Accept return
        </Button>
        <Button variant="outline" disabled={post.isPending} onClick={() => decide(false)}>
          Reject
        </Button>
      </div>
    </div>
  );
}

function Receive({ order, r }: { order: OrderDto; r: OrderReturnDto }) {
  const [open, setOpen] = useState(false);
  const [good, setGood] = useState<Counts>({});
  const [bad, setBad] = useState<Counts>({});
  const receive = useReturnPost(order, `/${r.id}/receive`);
  const cancel = useReturnPost(order, `/${r.id}/cancel`);
  const items = r.items.map((i) => ({
    variantId: i.variantId,
    restock: count(good[i.variantId]),
    discard: count(bad[i.variantId]),
  }));
  const total = items.reduce((sum, i) => sum + i.restock + i.discard, 0);
  const tooMany = r.items.some((i, n) => items[n].restock + items[n].discard > i.quantity);
  const error = receive.error ?? cancel.error;

  if (!open) {
    return (
      <div className="space-y-2">
        {error ? <ErrorState message={errorMessage(error)} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setOpen(true)}>
            The goods are here
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={cancel.isPending}
            onClick={() => cancel.submit({})}
          >
            Cancel return
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form
      className="max-w-xl space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (total && !tooMany) receive.submit({ items });
      }}
    >
      {error ? <ErrorState message={errorMessage(error)} /> : null}
      <p className="text-sm">Inspect every product and say what happens to it.</p>
      {r.items.map((i) => (
        <fieldset key={i.variantId} className="space-y-2">
          <legend className="text-sm font-medium">
            {i.productName} · {i.variantName} ({i.quantity} expected)
          </legend>
          <div className="grid grid-cols-2 gap-3">
            <Quantity
              id={`good-${i.variantId}`}
              label="Back into stock"
              max={i.quantity}
              value={good[i.variantId]}
              onChange={(v) => setGood({ ...good, [i.variantId]: v })}
            />
            <Quantity
              id={`bad-${i.variantId}`}
              label="Not sellable"
              max={i.quantity}
              value={bad[i.variantId]}
              onChange={(v) => setBad({ ...bad, [i.variantId]: v })}
            />
          </div>
        </fieldset>
      ))}
      {tooMany ? <p className="text-sm text-red-700">That is more than was expected.</p> : null}
      <p className="text-sm text-slate-500">
        What you leave out counts as missing. This cannot be undone.
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={receive.isPending || !total || tooMany}>
          Save inspection
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Go back
        </Button>
      </div>
    </form>
  );
}

function Quantity({
  id,
  label,
  max,
  value,
  onChange,
}: {
  id: string;
  label: ReactNode & string;
  max: number;
  value: string | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <Input
        id={id}
        type="number"
        min={0}
        max={max}
        placeholder="0"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function NewReturn({ order, onClose }: { order: OrderDto; onClose: () => void }) {
  const failed = order.status === 'FAILED';
  const [reason, setReason] = useState<OrderReturnReason>(failed ? 'NOT_DELIVERED' : 'DAMAGED');
  const [note, setNote] = useState('');
  // A parcel that was not delivered normally comes back complete.
  const [counts, setCounts] = useState<Counts>(
    failed
      ? Object.fromEntries(order.returnable.map((i) => [i.variantId, String(i.quantity)]))
      : {},
  );
  const post = useReturnPost(order, '', onClose);
  const items = order.returnable
    .map(({ variantId }) => ({ variantId, quantity: count(counts[variantId]) }))
    .filter((i) => i.quantity > 0);

  return (
    <form
      className="max-w-xl space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (items.length) {
          post.submit({ reason, items, ...(note.trim() ? { note: note.trim() } : {}) });
        }
      }}
    >
      {post.error ? <ErrorState message={errorMessage(post.error)} /> : null}
      {order.returnable.map(({ variantId, quantity }) => {
        const item = order.items.find((i) => i.variantId === variantId)!;
        return (
          <Quantity
            key={variantId}
            id={`return-${variantId}`}
            label={`${item.productName} · ${item.variantName} (up to ${quantity})`}
            max={quantity}
            value={counts[variantId]}
            onChange={(v) => setCounts({ ...counts, [variantId]: v })}
          />
        );
      })}
      <Field label="Reason" htmlFor="returnReason">
        <Select
          id="returnReason"
          value={reason}
          onChange={(e) => setReason(e.target.value as OrderReturnReason)}
        >
          {ORDER_RETURN_REASONS.map((value) => (
            <option key={value} value={value}>
              {humanize(value)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Internal note (optional)" htmlFor="returnNote">
        <Input
          id="returnNote"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <p className="text-sm text-slate-500">
        Stock changes when you have inspected the goods, not now.
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={post.isPending || !items.length}>
          Create return
        </Button>
        <Button type="button" variant="ghost" disabled={post.isPending} onClick={onClose}>
          Go back
        </Button>
      </div>
    </form>
  );
}
