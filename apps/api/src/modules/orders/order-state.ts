import { type Order, type Prisma } from '@prisma/client';
import { type OrderPaymentStatus, type OrderStatus, type PaymentStatus } from '@zylvexa/contracts';
import { AppException } from '../../common/errors/app.exception';

/**
 * Allowed order transitions. Stock is held from PENDING, leaves the ledger on SHIPPED and is
 * released on CANCELLED, so an order that has shipped can no longer be cancelled: its parcel is
 * delivered or the delivery fails. Goods that come back are inspected as a return.
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['READY_TO_SHIP', 'CANCELLED'],
  READY_TO_SHIP: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'FAILED'],
  DELIVERED: ['PARTIALLY_RETURNED', 'RETURNED'],
  CANCELLED: [],
  FAILED: [],
  RETURNED: [],
  PARTIALLY_RETURNED: ['RETURNED'],
};

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!ORDER_TRANSITIONS[from].includes(to)) throw AppException.invalidTransition(from, to);
}

/**
 * Customers can change their mind until the store confirms. After that, or once they have paid
 * online, only staff can cancel, because staff also decide about the refund.
 */
export function canCustomerCancel({
  status,
  paidTotal,
}: Pick<Order, 'status' | 'paidTotal'>): boolean {
  return status === 'PENDING' && paidTotal.isZero();
}

/** How long a customer has to pay an online order. Its stock is held meanwhile. */
export const PAYMENT_WINDOW_MS = 60 * 60_000;

/** A payment started at the last moment gets this long to finish before the order is cancelled. */
export const PAYMENT_GRACE_MS = 15 * 60_000;

/** `latest` is the status of the last attempt to pay. One in review may already hold the money. */
export function canPayOnline(
  o: Pick<Order, 'status' | 'paymentMethod' | 'paymentStatus' | 'paymentDueAt'>,
  latest: PaymentStatus | undefined,
  now = new Date(),
): boolean {
  return (
    o.paymentMethod === 'ONLINE' &&
    o.status === 'PENDING' &&
    o.paymentStatus === 'UNPAID' &&
    o.paymentDueAt !== null &&
    o.paymentDueAt > now &&
    latest !== 'REVIEW'
  );
}

const BEFORE_SHIPPING: readonly OrderStatus[] = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'READY_TO_SHIP',
];

/** Orders paid online are prepared only while the store has the money. */
export function assertPaidForNextStep(
  o: Pick<Order, 'status' | 'paymentMethod' | 'paymentStatus'>,
): void {
  if (o.paymentMethod !== 'ONLINE' || !BEFORE_SHIPPING.includes(o.status)) return;
  if (o.paymentStatus === 'UNPAID') {
    throw AppException.conflict('The customer has not paid for this order yet');
  }
  if (o.paymentStatus === 'REFUNDED') {
    throw AppException.conflict('This order was refunded in full. Cancel it instead');
  }
}

/** An order that was paid twice stays PAID while only the extra money goes back. */
export function orderPaymentStatus(
  total: Prisma.Decimal,
  paid: Prisma.Decimal,
  refunded: Prisma.Decimal,
): OrderPaymentStatus {
  if (refunded.gt(0) && paid.sub(refunded).lt(total)) {
    return refunded.gte(paid) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  }
  return paid.gte(total) ? 'PAID' : 'UNPAID';
}
