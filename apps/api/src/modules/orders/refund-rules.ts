import { type OrderPayment, Prisma, type Refund } from '@prisma/client';

const MINUTE_MS = 60_000;
/** Providers finish refunds within days. After this time somebody has to ask them. */
const OVERDUE_MS = 14 * 24 * 60 * MINUTE_MS;

const sum = (refunds: Pick<Refund, 'amount'>[]) =>
  refunds.reduce((total, r) => total.add(r.amount), new Prisma.Decimal(0));

/** A pending refund counts as money that is gone, so two refunds never exceed the payment. */
export function refundable(
  payment: Pick<OrderPayment, 'id' | 'amount'>,
  refunds: Pick<Refund, 'orderPaymentId' | 'status' | 'amount'>[],
): Prisma.Decimal {
  return payment.amount.sub(
    sum(refunds.filter((r) => r.orderPaymentId === payment.id && r.status !== 'FAILED')),
  );
}

/** Money received that the order does not need, less what is already on its way back. */
export function refundDue(
  order: { status: string; total: Prisma.Decimal; paidTotal: Prisma.Decimal },
  refunds: Pick<Refund, 'status' | 'amount'>[],
): Prisma.Decimal {
  const kept = order.paidTotal.sub(sum(refunds.filter((r) => r.status !== 'FAILED')));
  const due = order.status === 'CANCELLED' ? kept : kept.sub(order.total);
  return due.gt(0) ? due : new Prisma.Decimal(0);
}

/**
 * The provider never confirmed the refund, so nobody knows whether the money went back. It is never
 * sent again by itself: staff look it up at the provider and record what happened.
 */
export function needsCheck(
  r: Pick<Refund, 'status' | 'reference' | 'createdAt'>,
  now = Date.now(),
): boolean {
  if (r.status !== 'PENDING') return false;
  const age = now - r.createdAt.getTime();
  // Within the first minute the request may still be running.
  return age > (r.reference ? OVERDUE_MS : MINUTE_MS);
}
