'use client';

import { ORDER_PAYMENT_STATUSES, type OrderDto, type OrderStatus } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { Select } from '@zylvexa/ui';
import Link from 'next/link';
import { useState } from 'react';
import { type Column, DocumentList } from '@/components/document-list';
import { formatDateTime, humanize } from '@/lib/format';
import { OrderStatusBadge, orderStatusLabel, PaymentStatusBadge } from './shared';

/** Statuses an order can have today. Returns arrive with refunds in Phase 6. */
const FILTERS: OrderStatus[] = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'READY_TO_SHIP',
  'SHIPPED',
  'DELIVERED',
  'FAILED',
  'CANCELLED',
];

/** Online orders, newest first; `customerId` limits them to one customer. */
export function OrderList({ customerId = '' }: { customerId?: string }) {
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const customer: Column<OrderDto>[] = [
    {
      header: 'Customer',
      cell: (o) => (
        <>
          {o.customer.name}
          <span className="block text-xs text-slate-500">
            {o.shippingAddress.city} · {o.shippingAddress.phone}
          </span>
        </>
      ),
    },
  ];
  return (
    <DocumentList<OrderDto>
      scope="orders"
      path="/orders"
      searchLabel={customerId ? 'Search order number' : 'Search number, name or phone'}
      empty="No orders found"
      // Customers place orders at any time, so new ones must show up without a reload.
      refetchInterval={30_000}
      filter={{ status, paymentStatus, customerId }}
      filters={(resetPage) => (
        <>
          <Select
            aria-label="Status"
            className="w-44"
            value={status}
            onChange={(e) => (setStatus(e.target.value), resetPage())}
          >
            <option value="">Any status</option>
            {FILTERS.map((s) => (
              <option key={s} value={s}>
                {orderStatusLabel(s)}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Payment"
            className="w-44"
            value={paymentStatus}
            onChange={(e) => (setPaymentStatus(e.target.value), resetPage())}
          >
            <option value="">Paid and unpaid</option>
            {ORDER_PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        </>
      )}
      columns={[
        {
          header: 'Order',
          cell: (o) => (
            <Link
              className="whitespace-nowrap font-medium text-slate-900 underline"
              href={`/orders/${o.id}`}
            >
              {o.number}
            </Link>
          ),
        },
        { header: 'Placed', cell: (o) => formatDateTime(o.createdAt) },
        ...(customerId ? [] : customer),
        {
          header: 'Items',
          right: true,
          cell: (o) => o.items.reduce((count, i) => count + i.quantity, 0),
        },
        { header: 'Status', cell: (o) => <OrderStatusBadge status={o.status} /> },
        { header: 'Payment', cell: (o) => <PaymentStatusBadge status={o.paymentStatus} /> },
        { header: 'Total', right: true, cell: (o) => formatMoney(o.total, o.currency) },
      ]}
    />
  );
}
