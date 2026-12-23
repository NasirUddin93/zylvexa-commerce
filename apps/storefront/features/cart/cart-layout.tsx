import { buttonVariants } from '@zylvexa/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** The parts that the visitor's cart and the customer's cart have in common. */
export function CartLayout({ lines, summary }: { lines: ReactNode; summary: ReactNode }) {
  return (
    <div className="grid gap-8 md:grid-cols-3">
      <section className="space-y-3 md:col-span-2">
        <h1 className="text-2xl font-bold">Cart</h1>
        <ul className="space-y-3">{lines}</ul>
      </section>
      <aside className="h-fit space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        {summary}
      </aside>
    </div>
  );
}

export function CartRow({
  slug,
  name,
  detail,
  issue,
  children,
}: {
  slug: string;
  name: string;
  detail: string;
  issue?: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-3">
      <div>
        <Link href={`/products/${slug}`} className="font-medium underline">
          {name}
        </Link>
        <p className="text-sm text-slate-500">{detail}</p>
        {issue ? <p className="text-sm text-red-700">{issue}</p> : null}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </li>
  );
}

export function EmptyCart() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-bold">Your cart is empty</h1>
      <Link href="/products" className="mt-4 inline-block underline">
        Continue shopping
      </Link>
    </div>
  );
}

export function CheckoutLink() {
  return (
    <Link href="/checkout" className={buttonVariants({ className: 'w-full' })}>
      Checkout
    </Link>
  );
}

export const CLOSED = 'This store is not taking online orders right now.';
