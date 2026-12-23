'use client';

import { useQueryClient } from '@tanstack/react-query';
import { type OrderDto, type OrderStatus, PERMISSIONS } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { Button, type ButtonProps, Card, CardContent, ErrorState, Field, Input } from '@zylvexa/ui';
import { useState } from 'react';
import { useIdempotentPost } from '@/hooks/use-idempotent-post';
import { useCan } from '@/hooks/use-me';
import { ApiClientError, errorMessage } from '@/lib/api-client';
import { refreshOrders } from './shared';

interface Step {
  kind: 'status' | 'cancel' | 'payment';
  to?: OrderStatus;
  label: string;
  variant?: ButtonProps['variant'];
  /** Shown before running; these steps also accept some text. */
  confirm?: string;
}

const CANCEL: Step = {
  kind: 'cancel',
  label: 'Cancel order',
  variant: 'destructive',
  confirm: 'The reserved stock will become available again. This cannot be undone.',
};

/** What staff can do next. The API checks the status again. */
const STEPS: Partial<Record<OrderStatus, Step[]>> = {
  PENDING: [{ kind: 'status', to: 'CONFIRMED', label: 'Confirm order' }, CANCEL],
  CONFIRMED: [{ kind: 'status', to: 'PROCESSING', label: 'Start packing' }, CANCEL],
  PROCESSING: [{ kind: 'status', to: 'READY_TO_SHIP', label: 'Ready to ship' }, CANCEL],
  READY_TO_SHIP: [
    {
      kind: 'status',
      to: 'SHIPPED',
      label: 'Mark as shipped',
      confirm: 'The products will leave your stock. A shipped order can no longer be cancelled.',
    },
    CANCEL,
  ],
  SHIPPED: [
    {
      kind: 'status',
      to: 'DELIVERED',
      label: 'Mark as delivered',
      confirm: 'Confirm that the customer received the parcel. This cannot be undone.',
    },
    {
      kind: 'status',
      to: 'FAILED',
      label: 'Delivery failed',
      variant: 'destructive',
      confirm:
        'The products do not go back into stock by themselves. When the parcel returns, check it and add the products with a stock adjustment. This cannot be undone.',
    },
  ],
};

const TEXT_FIELD = {
  status: { label: 'Internal note (optional)', name: 'note', maxLength: 500 },
  cancel: { label: 'Internal reason (optional)', name: 'reason', maxLength: 500 },
  payment: { label: 'Receipt or remittance number (optional)', name: 'reference', maxLength: 100 },
} as const;

const orderError = (error: Error) =>
  error instanceof ApiClientError && error.code === 'INVALID_STATE_TRANSITION'
    ? 'The customer or a colleague changed this order in the meantime. This page now shows its current status.'
    : errorMessage(error);

/** Buttons that move one order on, for people who may manage orders. */
export function OrderActions({ order }: { order: OrderDto }) {
  const canManage = useCan()(PERMISSIONS.ORDERS_MANAGE);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<Step | null>(null);
  const [text, setText] = useState('');
  /** The step whose error is shown. */
  const [tried, setTried] = useState<Step['kind'] | null>(null);
  const show = (step: Step | null) => {
    setOpen(step);
    setText('');
    setTried(null);
  };
  // Also refresh after a failure: someone else may have changed the order.
  const options = { onSuccess: () => show(null), onSettled: () => refreshOrders(queryClient) };
  const posts = {
    status: useIdempotentPost(`/orders/${order.id}/status`, options),
    cancel: useIdempotentPost(`/orders/${order.id}/cancel`, options),
    payment: useIdempotentPost(`/orders/${order.id}/payments`, options),
  };
  if (!canManage) return null;

  const steps = [...(STEPS[order.status] ?? [])];
  if (order.status === 'DELIVERED' && order.paymentStatus === 'UNPAID') {
    steps.push({
      kind: 'payment',
      label: 'Record payment',
      confirm: `Confirm that you received the full ${formatMoney(order.total, order.currency)} for this order. This cannot be undone.`,
    });
  }
  // The order may have moved on while the panel was open.
  const current = steps.find((s) => s.label === open?.label);
  const busy = Object.values(posts).some((p) => p.isPending);
  const error = tried && posts[tried].error;

  const run = (step: Step) => {
    const typed = text.trim();
    setTried(step.kind);
    posts[step.kind].submit({
      ...(step.to ? { status: step.to } : {}),
      ...(step.confirm && typed ? { [TEXT_FIELD[step.kind].name]: typed } : {}),
    });
  };

  return (
    <div className="mb-6 space-y-3 empty:hidden">
      {error ? <ErrorState message={orderError(error)} /> : null}
      {current ? (
        <Card>
          <CardContent className="pt-5">
            <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), run(current))}>
              <p className="text-sm">{current.confirm}</p>
              <Field label={TEXT_FIELD[current.kind].label} htmlFor="orderActionText">
                <Input
                  id="orderActionText"
                  autoFocus
                  maxLength={TEXT_FIELD[current.kind].maxLength}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </Field>
              <div className="flex gap-2">
                <Button type="submit" variant={current.variant} disabled={busy}>
                  {current.label}
                </Button>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => show(null)}>
                  Go back
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : steps.length ? (
        <div className="flex flex-wrap gap-2">
          {steps.map((s) => (
            <Button
              key={s.label}
              variant={s.variant ? 'outline' : 'default'}
              disabled={busy}
              onClick={(e) => {
                if (s.confirm) show(s);
                // The next step takes this place at once, so a double-click must not run it too.
                else if (e.detail < 2) run(s);
              }}
            >
              {s.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
