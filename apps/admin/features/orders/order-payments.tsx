'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type OrderDto, PERMISSIONS, type RefundChannel, type RefundDto } from '@zylvexa/contracts';
import { compareDecimal, formatMoney, roundMoney } from '@zylvexa/shared-utils';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  Select,
  TD,
  TR,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useIdempotentPost } from '@/hooks/use-idempotent-post';
import { useCan } from '@/hooks/use-me';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { formatDateTime, humanize } from '@/lib/format';
import { AMOUNT_HINT, parseMoney } from '@/lib/money';
import { Notice, Section } from './section';
import { refreshOrders } from './shared';

type Payment = OrderDto['payments'][number];

const ATTEMPT = {
  PENDING: { label: 'Waiting for the customer', variant: 'warning' },
  SUCCEEDED: { label: 'Paid', variant: 'success' },
  FAILED: { label: 'Not paid', variant: 'secondary' },
  EXPIRED: { label: 'Not paid in time', variant: 'secondary' },
  REVIEW: { label: 'Check needed', variant: 'danger' },
} as const;

const REFUND = {
  PENDING: { label: 'On its way', variant: 'warning' },
  SUCCEEDED: { label: 'Refunded', variant: 'success' },
  FAILED: { label: 'Failed', variant: 'danger' },
} as const;

const positive = (amount: string) => compareDecimal(amount, '0') > 0;

/** Everything about the money of one order: what came in, what was tried, what went back. */
export function OrderPayments({ order }: { order: OrderDto }) {
  const can = useCan();
  const canRefund = can(PERMISSIONS.ORDERS_REFUND);
  const [refunding, setRefunding] = useState<string | null>(null);
  const money = (value: string) => formatMoney(value, order.currency);
  const payment = order.payments.find((p) => p.id === refunding && positive(p.refundable));
  const review = order.attempts.some((a) => a.status === 'REVIEW');

  return (
    <>
      {positive(order.refundDue) ? (
        <Notice>
          <strong>{money(order.refundDue)} to give back.</strong>{' '}
          {order.status === 'CANCELLED'
            ? 'The order is cancelled, but the customer has paid.'
            : 'The customer has paid more than the order costs.'}{' '}
          {canRefund ? 'Refund it below.' : 'Ask someone who may issue refunds.'}
        </Notice>
      ) : null}
      {review ? (
        <Notice>
          <strong>A payment needs your attention.</strong> SSLCommerz received another amount than
          the order costs, so it is not counted here. Look it up in your SSLCommerz panel, then
          agree with the customer and give the money back there if needed.
        </Notice>
      ) : null}

      {order.payments.length ? (
        <Section title="Payments" head={['When', 'Method', 'Reference', '>Amount', '']}>
          {order.payments.map((p) => (
            <TR key={p.id}>
              <TD className="whitespace-nowrap">{formatDateTime(p.createdAt)}</TD>
              <TD>
                {humanize(p.method)} {p.isTest ? <TestBadge /> : null}
              </TD>
              <TD className="break-all">{p.reference ?? '—'}</TD>
              <TD className="whitespace-nowrap text-right tabular-nums">{money(p.amount)}</TD>
              <TD className="text-right">
                {canRefund && positive(p.refundable) && refunding !== p.id ? (
                  <Button size="sm" variant="outline" onClick={() => setRefunding(p.id)}>
                    Refund
                  </Button>
                ) : null}
              </TD>
            </TR>
          ))}
        </Section>
      ) : null}

      {canRefund && payment ? (
        <RefundForm
          key={payment.id}
          order={order}
          payment={payment}
          onClose={() => setRefunding(null)}
        />
      ) : null}

      {order.refunds.length ? (
        <Section title="Refunds" head={['When', 'How', 'Reason', '>Amount', 'Result']}>
          {order.refunds.map((r) => (
            <TR key={r.id}>
              <TD className="whitespace-nowrap">{formatDateTime(r.createdAt)}</TD>
              <TD>
                {r.channel === 'PROVIDER' ? 'SSLCommerz' : 'By hand'}
                {r.reference ? (
                  <span className="block break-all text-xs text-slate-500">{r.reference}</span>
                ) : null}
              </TD>
              <TD className="break-words">{r.reason}</TD>
              <TD className="whitespace-nowrap text-right tabular-nums">{money(r.amount)}</TD>
              <TD>
                <Badge variant={r.needsCheck ? 'danger' : REFUND[r.status].variant}>
                  {r.needsCheck ? 'Unknown' : REFUND[r.status].label}
                </Badge>
                {r.note ? (
                  <span className="mt-1 block break-words text-xs text-slate-500">{r.note}</span>
                ) : null}
                {r.needsCheck && canRefund ? <ResolveRefund order={order} refund={r} /> : null}
              </TD>
            </TR>
          ))}
        </Section>
      ) : null}

      {order.attempts.length ? (
        <Section
          title="Online payment attempts"
          head={['When', 'SSLCommerz transaction ID', '>Amount', 'Result']}
          action={can(PERMISSIONS.ORDERS_MANAGE) ? <CheckPayment order={order} /> : null}
        >
          {order.attempts.map((a) => (
            <TR key={a.id}>
              <TD className="whitespace-nowrap">{formatDateTime(a.createdAt)}</TD>
              <TD className="break-all font-mono text-xs">{a.reference}</TD>
              <TD className="whitespace-nowrap text-right tabular-nums">{money(a.amount)}</TD>
              <TD>
                <Badge variant={ATTEMPT[a.status].variant}>{ATTEMPT[a.status].label}</Badge>{' '}
                {a.isTest ? <TestBadge /> : null}
                {a.note ? (
                  <span className="mt-1 block break-words text-xs text-slate-500">{a.note}</span>
                ) : null}
              </TD>
            </TR>
          ))}
        </Section>
      ) : null}
    </>
  );
}

const TestBadge = () => <Badge variant="warning">Test, no real money</Badge>;

/** Asks SSLCommerz now instead of waiting for its message. */
function CheckPayment({ order }: { order: OrderDto }) {
  const queryClient = useQueryClient();
  const check = useMutation({
    mutationFn: () => api.post<OrderDto>(`/orders/${order.id}/payment-check`),
    onSettled: () => refreshOrders(queryClient),
  });
  const run = useSingleFlight(check.mutateAsync);
  if (order.attempts.every((a) => a.status === 'SUCCEEDED' || a.status === 'REVIEW')) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {check.error ? <span className="text-red-700">{errorMessage(check.error)}</span> : null}
      {check.isSuccess ? <span className="text-slate-500">Up to date</span> : null}
      <Button size="sm" variant="outline" disabled={check.isPending} onClick={() => run()}>
        {check.isPending ? 'Checking…' : 'Check with SSLCommerz'}
      </Button>
    </div>
  );
}

function RefundForm({
  order,
  payment,
  onClose,
}: {
  order: OrderDto;
  payment: Payment;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { currency } = order;
  const online = payment.method === 'ONLINE';
  // Goods that came back and were not refunded yet.
  const returned = order.returns.find(
    (r) =>
      r.status === 'RECEIVED' &&
      !order.refunds.some((f) => f.orderReturnId === r.id && f.status !== 'FAILED'),
  );
  // Money that is due back is the usual reason to refund.
  const due = positive(order.refundDue)
    ? order.refundDue
    : returned
      ? returned.value
      : payment.refundable;
  const [form, setForm] = useState({
    amount: roundMoney(
      compareDecimal(due, payment.refundable) < 0 ? due : payment.refundable,
      currency,
    ),
    channel: (online ? 'PROVIDER' : 'MANUAL') as RefundChannel,
    reason: returned ? `Return ${returned.number}` : '',
    reference: '',
    orderReturnId: returned?.id,
  });
  const post = useIdempotentPost<OrderDto>(`/orders/${order.id}/refunds`, {
    onSuccess: onClose,
    onSettled: () => refreshOrders(queryClient),
  });
  const amount = parseMoney(form.amount, currency);
  const amountError = !amount
    ? form.amount && AMOUNT_HINT
    : compareDecimal(amount, payment.refundable) > 0
      ? `At most ${formatMoney(payment.refundable, currency)} is left of this payment`
      : !positive(amount) && 'Enter an amount above zero';
  const manual = form.channel === 'MANUAL';

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Refund</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="max-w-xl space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!amount || amountError) return;
            post.submit({
              orderPaymentId: payment.id,
              amount,
              channel: form.channel,
              reason: form.reason.trim(),
              orderReturnId: form.orderReturnId,
              ...(manual && form.reference.trim() ? { reference: form.reference.trim() } : {}),
            });
          }}
        >
          {post.error ? <ErrorState message={errorMessage(post.error)} /> : null}
          <Field
            label={`Amount (${currency})`}
            htmlFor="refundAmount"
            error={amountError || undefined}
          >
            <Input
              id="refundAmount"
              inputMode="decimal"
              autoFocus
              required
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
          </Field>
          {online ? (
            <Field label="How" htmlFor="refundChannel">
              <Select
                id="refundChannel"
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value as RefundChannel })}
              >
                <option value="PROVIDER">Through SSLCommerz, the way it was paid</option>
                <option value="MANUAL">I have already given it back another way</option>
              </Select>
            </Field>
          ) : null}
          <Field label="Reason" htmlFor="refundReason">
            <Input
              id="refundReason"
              required
              maxLength={200}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </Field>
          {manual ? (
            <Field label="Receipt or transfer number (optional)" htmlFor="refundReference">
              <Input
                id="refundReference"
                maxLength={100}
                value={form.reference}
                onChange={(e) => setForm({ ...form, reference: e.target.value })}
              />
            </Field>
          ) : null}
          <p className="text-sm text-slate-500">
            {manual
              ? 'This only records the refund, so give the money back yourself.'
              : 'SSLCommerz sends the money back. This can take some days.'}{' '}
            The customer gets an email once it is done. This cannot be undone. Stock does not
            change.
          </p>
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" disabled={post.isPending || !!amountError}>
              {post.isPending
                ? 'Refunding…'
                : amount && !amountError
                  ? `Refund ${formatMoney(amount, currency)}`
                  : 'Refund'}
            </Button>
            <Button type="button" variant="ghost" disabled={post.isPending} onClick={onClose}>
              Go back
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** For a refund that SSLCommerz never confirmed: staff look it up there and say what happened. */
function ResolveRefund({ order, refund }: { order: OrderDto; refund: RefundDto }) {
  const queryClient = useQueryClient();
  const [answer, setAnswer] = useState<boolean | null>(null);
  const post = useIdempotentPost<OrderDto>(`/orders/${order.id}/refunds/${refund.id}/resolve`, {
    onSettled: () => refreshOrders(queryClient),
  });
  return (
    <div className="mt-2 max-w-xs space-y-2 text-xs">
      {post.error ? <p className="text-red-700">{errorMessage(post.error)}</p> : null}
      {answer === null ? (
        <>
          <p>Look in your SSLCommerz panel: was the money sent back?</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setAnswer(true)}>
              Yes, it was
            </Button>
            <Button size="sm" variant="outline" onClick={() => setAnswer(false)}>
              No, it was not
            </Button>
          </div>
        </>
      ) : (
        <>
          <p>
            {answer
              ? 'The refund will be marked as done.'
              : 'The refund will be marked as failed, and the amount can be refunded again.'}{' '}
            This cannot be undone.
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={post.isPending}
              onClick={() => post.submit({ succeeded: answer })}
            >
              Save
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={post.isPending}
              onClick={() => setAnswer(null)}
            >
              Go back
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
