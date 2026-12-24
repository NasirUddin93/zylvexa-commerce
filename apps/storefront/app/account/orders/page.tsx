import { formatMoney } from '@zylvexa/shared-utils';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LocalTime } from '@/components/local-time';
import { Pager } from '@/components/pager';
import { StatusBadge } from '@/features/orders/status';
import { getOrders, orSignIn } from '@/lib/customer';
import { assertPageExists, parsePage } from '@/lib/seo';

export const metadata: Metadata = { title: 'Your orders', robots: { index: false } };

type Props = { searchParams: Promise<{ page?: string }> };

export default async function OrdersPage({ searchParams }: Props) {
  const page = parsePage((await searchParams).page);
  const { data: orders, meta } = orSignIn(await getOrders(page), '/account/orders');
  assertPageExists(meta, page);
  return (
    <>
      <h1 className="text-2xl font-bold">Your orders</h1>
      {orders.length === 0 ? (
        <p className="text-sm text-slate-500">
          You have not ordered anything yet.{' '}
          <Link href="/products" className="underline">
            See all products
          </Link>
        </p>
      ) : null}
      <ul className="space-y-3">
        {orders.map((order) => (
          <li key={order.id}>
            <Link
              href={`/account/orders/${order.id}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm hover:shadow-md"
            >
              <span>
                <strong className="block font-medium">{order.number}</strong>
                <span className="text-slate-500">
                  <LocalTime iso={order.createdAt} />
                </span>
              </span>
              <StatusBadge status={order.status} canPay={order.canPay} />
              <span className="font-semibold">{formatMoney(order.total, order.currency)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Pager meta={meta} basePath="/account/orders" />
    </>
  );
}
