import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LocalTime } from '@/components/local-time';
import { OrderItems } from '@/components/order-items';
import { Totals } from '@/components/totals';
import { AddressText } from '@/features/account/address-text';
import { CancelOrder } from '@/features/orders/cancel-order';
import { StatusBadge, Timeline } from '@/features/orders/status';
import { COUNTRIES } from '@/lib/countries';
import { getOrder, orSignIn } from '@/lib/customer';

export const metadata: Metadata = { title: 'Your order', robots: { index: false } };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ placed?: string }>;
};

export default async function OrderPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { order } = orSignIn(await getOrder(id), `/account/orders/${encodeURIComponent(id)}`);
  if (!order) notFound();
  const { placed } = await searchParams;
  const open = order.status !== 'CANCELLED' && order.status !== 'FAILED';
  const paymentNote = order.paymentStatus === 'PAID' ? 'Paid' : open ? 'Not paid yet' : null;

  return (
    <>
      {placed && order.status === 'PENDING' ? (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          Thank you! The store has received your order and will confirm it soon.
        </p>
      ) : null}
      <header className="space-y-1">
        <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold">
          Order {order.number} <StatusBadge status={order.status} />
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
          Cash on delivery{paymentNote ? ` · ${paymentNote}` : ''}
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
          <Timeline entries={order.timeline} />
        </section>
      </div>
      {order.canCancel ? <CancelOrder id={order.id} /> : null}
    </>
  );
}
