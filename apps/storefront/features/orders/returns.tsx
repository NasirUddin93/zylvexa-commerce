'use client';

import type { CustomerOrderDto, OrderReturnReason, OrderReturnStatus } from '@zylvexa/contracts';
import { Button, Field, Input, Select, Textarea } from '@zylvexa/ui';
import { useRef, useState } from 'react';
import { FormMessage } from '@/components/form-message';
import { text, useSubmit } from '@/components/use-submit';
import { requestReturn } from './actions';

const REASONS: Partial<Record<OrderReturnReason, string>> = {
  DAMAGED: 'It is damaged or does not work',
  WRONG_ITEM: 'I got the wrong product',
  NOT_AS_DESCRIBED: 'It is not as described',
  CHANGED_MIND: 'I changed my mind',
  OTHER: 'Another reason',
};

const STATUS: Record<OrderReturnStatus, string> = {
  REQUESTED: 'The store will answer your request.',
  APPROVED: 'Accepted. The store waits for the products.',
  REJECTED: 'The store did not accept this return.',
  RECEIVED: 'The store has received the products.',
  CANCELLED: 'Cancelled.',
};

/** What the shopper sends back, and the form to ask for it. */
export function Returns({ order }: { order: CustomerOrderDto }) {
  const [open, setOpen] = useState(false);
  if (!order.returns.length && !order.returnable.length) return null;
  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="font-semibold">Returns</h2>
      {order.returns.map((r) => (
        <div key={r.id} className="space-y-1 text-sm">
          <p className="font-medium">{r.number}</p>
          <ul>
            {r.items.map((i) => (
              <li key={i.variantId}>
                {i.quantity} × {i.productName} ({i.variantName})
              </li>
            ))}
          </ul>
          <p className="text-slate-500">{STATUS[r.status]}</p>
          {r.reply ? <p className="break-words">Message from the store: {r.reply}</p> : null}
        </div>
      ))}
      {!order.returnable.length ? null : open ? (
        <ReturnForm order={order} onDone={() => setOpen(false)} />
      ) : (
        <Button variant="outline" onClick={() => setOpen(true)}>
          Return something
        </Button>
      )}
    </section>
  );
}

function ReturnForm({ order, onDone }: { order: CustomerOrderDto; onDone: () => void }) {
  const attempt = useRef({ body: '', key: '' });
  const { result, pending, onSubmit } = useSubmit(async (form) => {
    const items = order.returnable
      .map(({ variantId }) => ({ variantId, quantity: Number(text(form, variantId) || 0) }))
      .filter((i) => i.quantity > 0);
    if (!items.length) return { error: 'Enter how many products you want to return.' };
    const input = {
      reason: text(form, 'reason') as OrderReturnReason,
      note: text(form, 'returnNote') || undefined,
      items,
    };
    const body = JSON.stringify(input);
    if (attempt.current.body !== body) attempt.current = { body, key: crypto.randomUUID() };
    const answer = await requestReturn(order.id, input, attempt.current.key);
    if (answer.ok) onDone();
    return answer;
  });
  return (
    <form method="post" onSubmit={onSubmit} className="max-w-md space-y-4">
      {order.returnable.map(({ variantId, quantity }) => {
        const item = order.items.find((i) => i.variantId === variantId)!;
        return (
          <Field
            key={variantId}
            label={`${item.productName}, ${item.variantName} (up to ${quantity})`}
            htmlFor={variantId}
          >
            <Input
              id={variantId}
              name={variantId}
              type="number"
              min={0}
              max={quantity}
              defaultValue={0}
            />
          </Field>
        );
      })}
      <Field label="Reason" htmlFor="reason">
        <Select id="reason" name="reason" required defaultValue="">
          <option value="" disabled>
            Choose a reason
          </option>
          {Object.entries(REASONS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Message to the store (optional)" htmlFor="returnNote">
        <Textarea id="returnNote" name="returnNote" maxLength={500} />
      </Field>
      <p className="text-sm text-slate-500">
        Keep the products until the store has answered. It also tells you how you get your money
        back.
      </p>
      <FormMessage result={result} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          Ask for a return
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={onDone}>
          Not now
        </Button>
      </div>
    </form>
  );
}
