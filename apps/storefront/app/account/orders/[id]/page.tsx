import type { CustomerOrderDto } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LocalTime } from '@/components/local-time';
import { OrderItems } from '@/components/order-items';
import { Totals } from '@/components/totals';
import { AddressText } from '@/features/account/address-text';
import { CancelOrder } from '@/features/orders/cancel-order';
import { Parcel } from '@/features/orders/parcel';
import { OnlinePayment } from '@/features/orders/payment';
import { Returns } from '@/features/orders/returns';
import { StatusBadge, Timeline } from '@/features/orders/status';
import { COUNTRIES } from '@/lib/countries';
import { getOrder, orSignIn } from '@/lib/customer';

export const metadata: Metadata = { title: 'Your order', robots: { index: false } };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ placed?: string; returned?: string }>;
};

function paymentNote(order: CustomerOrderDto): string | null {
  switch (order.paymentStatus) {
    case 'PAID':
      return 'Paid';
    case 'REFUNDED':
      return 'Refunded';
    case 'PARTIALLY_REFUNDED':
      return `Paid, of which ${formatMoney(order.refundedTotal, order.currency)} was refunded`;
    case 'UNPAID':
      return order.status === 'CANCELLED' || order.status === 'FAILED' ? null : 'Not paid yet';
  }
}

export default async function OrderPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { placed, returned } = await searchParams;
  const { order } = orSignIn(
    await getOrder(id, !!returned),
    `/account/orders/${encodeURIComponent(id)}${returned ? '?returned=1' : ''}`,
  );
  if (!order) notFound();
  const online = order.paymentMethod === 'ONLINE';

  return (
    <>
      {placed && order.status === 'PENDING' && !online ? (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          Thank you! The store has received your order and will confirm it soon.
        </p>
      ) : null}
      {online ? <OnlinePayment order={order} returned={!!returned} /> : null}
      <header className="space-y-1">
        <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold">
          Order {order.number} <StatusBadge status={order.status} canPay={order.canPay} />
        </h1>
        <p className="text-sm text-slate-500">
          Placed <LocalTime iso={order.createdAt} />
        </p>
      </header>
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Products</h2>
        <OrderItems items={order.items} currency={order.currency} />
        <Totals totals={order} />
        <p className="text-sm text-slate-500">
          {[online ? 'Online payment' : 'Cash on delivery', paymentNote(order)]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </section>
      <div className="grid gap-6 sm:grid-cols-2">
        <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Delivery address</h2>
          <AddressText address={order.shippingAddress} countries={COUNTRIES} />
          {order.note ? (
            <p className="text-sm whitespace-pre-line text-slate-500">Note: {order.note}</p>
          ) : null}
        </section>
        <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Progress</h2>
          {order.shipment ? <Parcel shipment={order.shipment} /> : null}
          <Timeline entries={order.timeline} />
        </section>
      </div>
      <Returns order={order} />
      {order.canCancel ? <CancelOrder id={order.id} /> : null}
    </>
  );
}
