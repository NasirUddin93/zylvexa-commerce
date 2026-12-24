'use client';

import { ORDER_PAYMENT_STATUSES, ORDER_STATUSES, type OrderDto } from '@zylvexa/contracts';
import { compareDecimal, formatMoney } from '@zylvexa/shared-utils';
import { Badge, Select } from '@zylvexa/ui';
import Link from 'next/link';
import { useState } from 'react';
import { type Column } from '@/components/data-table';
import { DocumentList } from '@/components/document-list';
import { formatDateTime, humanize } from '@/lib/format';
import { OrderStatusBadge, orderStatusLabel, PaymentStatusBadge } from './shared';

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
            {ORDER_STATUSES.map((s) => (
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
            <option value="">Any payment</option>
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
        {
          header: 'Status',
          cell: (o) => (
            <span className="flex flex-wrap gap-1">
              <OrderStatusBadge status={o.status} />
              {o.returns.some((r) => r.status === 'REQUESTED') ? (
                <Badge variant="warning">Return asked</Badge>
              ) : null}
              {o.shipments.some((s) => s.needsCheck) ? (
                <Badge variant="danger">Check parcel</Badge>
              ) : null}
            </span>
          ),
        },
        {
          header: 'Payment',
          cell: (o) => (
            <span className="flex flex-wrap gap-1">
              <PaymentStatusBadge status={o.paymentStatus} />
              {compareDecimal(o.refundDue, '0') > 0 ? (
                <Badge variant="danger">Refund due</Badge>
              ) : null}
              {o.payments.some((p) => p.isTest) ? <Badge variant="warning">Test</Badge> : null}
            </span>
          ),
        },
        { header: 'Total', right: true, cell: (o) => formatMoney(o.total, o.currency) },
      ]}
    />
  );
}
