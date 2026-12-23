'use client';

import { type QueryClient } from '@tanstack/react-query';
import { type OrderPaymentStatus, type OrderStatus } from '@zylvexa/contracts';
import { Badge, type BadgeProps } from '@zylvexa/ui';
import { humanize } from '@/lib/format';

const VARIANT: Record<OrderStatus, BadgeProps['variant']> = {
  PENDING: 'warning',
  CONFIRMED: 'default',
  PROCESSING: 'default',
  READY_TO_SHIP: 'default',
  SHIPPED: 'default',
  DELIVERED: 'success',
  CANCELLED: 'secondary',
  FAILED: 'danger',
  RETURNED: 'secondary',
  PARTIALLY_RETURNED: 'secondary',
};

/** PENDING is what staff must act on first, so it says what it waits for. */
export const orderStatusLabel = (status: OrderStatus) =>
  status === 'PENDING' ? 'New' : status === 'FAILED' ? 'Delivery failed' : humanize(status);

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge variant={VARIANT[status]}>{orderStatusLabel(status)}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: OrderPaymentStatus }) {
  return <Badge variant={status === 'PAID' ? 'success' : 'secondary'}>{humanize(status)}</Badge>;
}

/** Shipping and cancelling change stock, so inventory screens must refresh too. */
export function refreshOrders(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['orders'] }),
    queryClient.invalidateQueries({ queryKey: ['inventory'] }),
  ]);
}
