import { Prisma } from '@prisma/client';
import {
  ORDER_STATUSES,
  type OrderPaymentStatus,
  type OrderStatus,
  type RefundStatus,
} from '@zylvexa/contracts';
import {
  assertOrderTransition,
  assertPaidForNextStep,
  canCustomerCancel,
  ORDER_TRANSITIONS,
  orderPaymentStatus,
} from './order-state';
import { needsCheck, refundable, refundDue } from './refund-rules';

describe('order state machine', () => {
  it('walks the lifecycle one step at a time', () => {
    const path = [
      'PENDING',
      'CONFIRMED',
      'PROCESSING',
      'READY_TO_SHIP',
      'SHIPPED',
      'DELIVERED',
    ] as const;
    for (let i = 1; i < path.length; i++) {
      expect(() => assertOrderTransition(path[i - 1], path[i])).not.toThrow();
      expect(() => assertOrderTransition(path[i], path[i - 1])).toThrow();
    }
    expect(() => assertOrderTransition('PENDING', 'SHIPPED')).toThrow(
      'Cannot move from PENDING to SHIPPED',
    );
  });

  it('can be cancelled until the goods leave the warehouse', () => {
    const cancellable = ORDER_STATUSES.filter((s) => ORDER_TRANSITIONS[s].includes('CANCELLED'));
    expect(cancellable).toEqual(['PENDING', 'CONFIRMED', 'PROCESSING', 'READY_TO_SHIP']);
  });

  it('fails only orders that were on their way', () => {
    const failing = ORDER_STATUSES.filter((s) => ORDER_TRANSITIONS[s].includes('FAILED'));
    expect(failing).toEqual(['SHIPPED']);
  });

  it('repeating a step is refused, so stock cannot leave twice', () => {
    for (const status of ORDER_STATUSES) {
      expect(() => assertOrderTransition(status, status)).toThrow();
    }
  });

  it('lets customers cancel only until the store confirms', () => {
    const can = (paid: string) =>
      ORDER_STATUSES.filter((status) =>
        canCustomerCancel({ status, paidTotal: new Prisma.Decimal(paid) }),
      );
    expect(can('0')).toEqual(['PENDING']);
    // A payment that staff still have to look at.
    expect(can('100')).toEqual([]);
  });
});

describe('order payment', () => {
  const status = (total: number, paid: number, refunded: number) =>
    orderPaymentStatus(
      new Prisma.Decimal(total),
      new Prisma.Decimal(paid),
      new Prisma.Decimal(refunded),
    );

  it.each([
    ['nothing received', 100, 0, 0, 'UNPAID'],
    ['an order that is free', 0, 0, 0, 'PAID'],
    ['the full amount', 100, 100, 0, 'PAID'],
    ['part of it back', 100, 100, 1, 'PARTIALLY_REFUNDED'],
    ['all of it back', 100, 100, 100, 'REFUNDED'],
    ['paid twice', 100, 200, 0, 'PAID'],
    ['paid twice, the extra money back', 100, 200, 100, 'PAID'],
    ['paid twice, everything back', 100, 200, 200, 'REFUNDED'],
  ])('%s', (_, total, paid, refunded, expected) => {
    expect(status(total, paid, refunded)).toBe(expected);
  });

  it('prepares online orders only while the money is there', () => {
    const next = (paymentStatus: OrderPaymentStatus, status: OrderStatus = 'PENDING') =>
      assertPaidForNextStep({ paymentMethod: 'ONLINE', paymentStatus, status });
    expect(() => next('UNPAID')).toThrow('has not paid');
    expect(() => next('REFUNDED')).toThrow('refunded in full');
    expect(() => next('PAID')).not.toThrow();
    // The parcel is on its way, so its delivery must still be recorded.
    expect(() => next('REFUNDED', 'SHIPPED')).not.toThrow();
  });
});

describe('refund rules', () => {
  const D = (value: number) => new Prisma.Decimal(value);
  const refund = (status: RefundStatus, amount: number, orderPaymentId = 'p1') => ({
    orderPaymentId,
    status,
    amount: D(amount),
  });

  it('reserves money for pending refunds and frees it when one fails', () => {
    const refunds = [refund('PENDING', 30), refund('SUCCEEDED', 20), refund('FAILED', 50)];
    expect(refundable({ id: 'p1', amount: D(100) }, refunds).toFixed()).toBe('50');
    expect(refundable({ id: 'p2', amount: D(100) }, refunds).toFixed()).toBe('100');
  });

  it('knows how much money the order does not need', () => {
    const due = (status: OrderStatus, paid: number, refunds = [refund('FAILED', 100)]) =>
      refundDue({ status, total: D(100), paidTotal: D(paid) }, refunds).toFixed();
    expect(due('CONFIRMED', 100)).toBe('0');
    expect(due('CONFIRMED', 200)).toBe('100');
    expect(due('CANCELLED', 100)).toBe('100');
    expect(due('CANCELLED', 100, [refund('PENDING', 100)])).toBe('0');
    // A gift to the customer does not make the store owe a negative amount.
    expect(due('DELIVERED', 100, [refund('SUCCEEDED', 10)])).toBe('0');
  });

  it('asks staff to look only when no answer can be expected any more', () => {
    const at = (reference: string | null, ageMs: number) =>
      needsCheck({ status: 'PENDING', reference, createdAt: new Date(0) }, ageMs);
    const day = 24 * 3_600_000;
    expect(at(null, 10_000)).toBe(false);
    expect(at(null, 61_000)).toBe(true);
    expect(at('ref', day)).toBe(false);
    expect(at('ref', 15 * day)).toBe(true);
  });
});
