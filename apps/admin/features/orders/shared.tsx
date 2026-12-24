'use client';

import { type QueryClient } from '@tanstack/react-query';
import {
  type OrderPaymentStatus,
  type OrderReturnStatus,
  type OrderStatus,
  type ShipmentStatus,
} from '@zylvexa/contracts';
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

const PAYMENT_VARIANT: Record<OrderPaymentStatus, BadgeProps['variant']> = {
  UNPAID: 'secondary',
  PAID: 'success',
  PARTIALLY_REFUNDED: 'warning',
  REFUNDED: 'secondary',
};

export function PaymentStatusBadge({ status }: { status: OrderPaymentStatus }) {
  return <Badge variant={PAYMENT_VARIANT[status]}>{humanize(status)}</Badge>;
}

export const SHIPMENT: Record<ShipmentStatus, { label: string; variant: BadgeProps['variant'] }> = {
  BOOKING: { label: 'Booking…', variant: 'warning' },
  BOOKED: { label: 'Booked', variant: 'default' },
  IN_TRANSIT: { label: 'On its way', variant: 'default' },
  PARTLY_DELIVERED: { label: 'Partly delivered', variant: 'warning' },
  DELIVERED: { label: 'Delivered', variant: 'success' },
  RETURNED: { label: 'Coming back', variant: 'danger' },
  CANCELLED: { label: 'Cancelled', variant: 'secondary' },
  REFUSED: { label: 'Not accepted', variant: 'danger' },
};

export function ShipmentBadge({ s }: { s: { status: ShipmentStatus; needsCheck: boolean } }) {
  return s.needsCheck ? (
    <Badge variant="danger">Check needed</Badge>
  ) : (
    <Badge variant={SHIPMENT[s.status].variant}>{SHIPMENT[s.status].label}</Badge>
  );
}

export const RETURN: Record<OrderReturnStatus, { label: string; variant: BadgeProps['variant'] }> =
  {
    REQUESTED: { label: 'Asked by customer', variant: 'warning' },
    APPROVED: { label: 'Waiting for the goods', variant: 'default' },
    REJECTED: { label: 'Rejected', variant: 'secondary' },
    RECEIVED: { label: 'Received', variant: 'success' },
    CANCELLED: { label: 'Cancelled', variant: 'secondary' },
  };

export function ReturnBadge({ status }: { status: OrderReturnStatus }) {
  return <Badge variant={RETURN[status].variant}>{RETURN[status].label}</Badge>;
}

/** Shipping and cancelling change stock, so inventory screens must refresh too. */
export function refreshOrders(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['orders'] }),
    queryClient.invalidateQueries({ queryKey: ['inventory'] }),
  ]);
}
