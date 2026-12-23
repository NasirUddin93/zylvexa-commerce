'use client';

import { useQuery } from '@tanstack/react-query';
import { type OrderDto, PERMISSIONS } from '@zylvexa/contracts';
import { compareDecimal, formatMoney } from '@zylvexa/shared-utils';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingState,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Detail } from '@/components/detail';
import { PageHeader } from '@/components/page-header';
import { OrderActions } from '@/features/orders/order-actions';
import { OrderStatusBadge, orderStatusLabel, PaymentStatusBadge } from '@/features/orders/shared';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';
import { formatDateTime, humanize } from '@/lib/format';

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const canSeeCustomer = useCan()(PERMISSIONS.CUSTOMERS_READ);
  const query = useQuery({
    queryKey: ['orders', 'order', id],
    queryFn: () => api.get<OrderDto>(`/orders/${id}`),
  });

  if (query.isLoading) return <LoadingState />;
  // A failed refresh keeps what is on screen, so a step that lost its answer can be sent again.
  if (!query.data) {
    return (
      <div className="space-y-4">
        <ErrorState message={errorMessage(query.error)} />
        <Link className="text-sm underline" href="/orders">
          Back to orders
        </Link>
      </div>
    );
  }
  const order = query.data;
  const { customer, shippingAddress: to } = order;
  const money = (value: string) => formatMoney(value, order.currency);
  const totals: [string, string][] = [
    ['Subtotal', order.subtotal],
    ...(compareDecimal(order.discountTotal, '0') > 0
      ? [['Discount', `-${order.discountTotal}`] as [string, string]]
      : []),
    ['Tax', order.taxTotal],
    ['Delivery', order.deliveryFee],
  ];

  return (
    <>
      <Link className="text-sm text-slate-500 hover:underline" href="/orders">
        ← Orders
      </Link>
      <PageHeader title={order.number} description={`Ships from ${order.warehouseName}`} />
      <OrderActions order={order} />

      <Card className="mb-6">
        <CardContent className="pt-5">
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Detail label="Status">
              <OrderStatusBadge status={order.status} />
            </Detail>
            <Detail label="Payment">
              <PaymentStatusBadge status={order.paymentStatus} /> {humanize(order.paymentMethod)}
            </Detail>
            <Detail label="Placed">{formatDateTime(order.createdAt)}</Detail>
            <Detail label="Customer">
              {canSeeCustomer ? (
                <Link className="underline" href={`/customers/${customer.id}`}>
                  {customer.name}
                </Link>
              ) : (
                customer.name
              )}
              <span className="block break-words text-xs text-slate-500">{customer.email}</span>
            </Detail>
            <Detail label="Deliver to">
              {to.recipientName}
              <span className="block">{to.phone}</span>
            </Detail>
            <Detail label="Address">
              <span className="block">{to.line1}</span>
              {to.line2 ? <span className="block">{to.line2}</span> : null}
              <span className="block">
                {[to.city, to.region, to.postalCode, to.countryCode].filter(Boolean).join(', ')}
              </span>
            </Detail>
            {order.note ? (
              <div className="col-span-2">
                <Detail label="Message from the customer">
                  <span className="whitespace-pre-line break-words">{order.note}</span>
                </Detail>
              </div>
            ) : null}
          </dl>
        </CardContent>
        <Table>
          <THead>
            <TR>
              <TH>Product</TH>
              <TH className="text-right">Quantity</TH>
              <TH className="text-right">Price</TH>
              <TH className="text-right">Tax</TH>
              <TH className="text-right">Subtotal</TH>
            </TR>
          </THead>
          <TBody>
            {order.items.map((i) => (
              <TR key={i.variantId}>
                <TD>
                  <span className="font-medium text-slate-900">
                    {i.productName} · {i.variantName}
                  </span>
                  <span className="block font-mono text-xs text-slate-500">{i.sku}</span>
                </TD>
                <TD className="text-right tabular-nums">{i.quantity}</TD>
                <TD className="whitespace-nowrap text-right tabular-nums">{money(i.unitPrice)}</TD>
                <TD className="text-right tabular-nums">{i.taxRate}%</TD>
                <TD className="whitespace-nowrap text-right tabular-nums">{money(i.subtotal)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <dl className="ml-auto grid max-w-xs grid-cols-2 gap-1 p-4 text-right text-sm tabular-nums">
          {totals.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-slate-500">{label}</dt>
              <dd>{money(value)}</dd>
            </div>
          ))}
          <dt className="font-semibold">Total</dt>
          <dd className="font-semibold">{money(order.total)}</dd>
        </dl>
      </Card>

      {order.payments.length ? (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Payments</CardTitle>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>When</TH>
                <TH>Method</TH>
                <TH>Reference</TH>
                <TH className="text-right">Amount</TH>
              </TR>
            </THead>
            <TBody>
              {order.payments.map((p) => (
                <TR key={p.id}>
                  <TD className="whitespace-nowrap">{formatDateTime(p.createdAt)}</TD>
                  <TD>{humanize(p.method)}</TD>
                  <TD className="break-words">{p.reference ?? '—'}</TD>
                  <TD className="whitespace-nowrap text-right tabular-nums">{money(p.amount)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>History</CardTitle>
        </CardHeader>
        <Table>
          <THead>
            <TR>
              <TH>When</TH>
              <TH>Status</TH>
              <TH>By</TH>
              <TH>Internal note</TH>
            </TR>
          </THead>
          <TBody>
            {order.history.map((h) => (
              <TR key={h.toStatus}>
                <TD className="whitespace-nowrap">{formatDateTime(h.createdAt)}</TD>
                <TD>{orderStatusLabel(h.toStatus)}</TD>
                <TD>{h.changedById ? 'Staff' : 'Customer'}</TD>
                <TD className="break-words">{h.note ?? '—'}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </>
  );
}
