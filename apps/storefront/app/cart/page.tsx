'use client';

import { addDecimal, formatMoney, multiplyDecimal } from '@zylvexa/shared-utils';
import { Button, Input } from '@zylvexa/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useCart } from '@/features/cart/cart-store';

export default function CartPage() {
  const { lines, setQuantity, remove } = useCart();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  if (!lines.length) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-2xl font-bold">Your cart is empty</h1>
        <Link href="/products" className="mt-4 inline-block underline">
          Continue shopping
        </Link>
      </div>
    );
  }
  const currency = lines[0].currency;
  const subtotal = lines.reduce(
    (sum, l) => addDecimal(sum, multiplyDecimal(l.price, l.quantity)),
    '0',
  );

  return (
    <div className="grid gap-8 md:grid-cols-3">
      <div className="space-y-3 md:col-span-2">
        <h1 className="text-2xl font-bold">Cart</h1>
        {lines.map((l) => (
          <div
            key={l.variantId}
            className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-3"
          >
            <div>
              <Link href={`/products/${l.slug}`} className="font-medium underline">
                {l.productName}
              </Link>
              <p className="text-sm text-slate-500">
                {l.variantName} · {formatMoney(l.price, l.currency)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Quantity of ${l.productName}`}
                type="number"
                min={1}
                max={99}
                className="w-20"
                value={l.quantity}
                onChange={(e) => setQuantity(l.variantId, Number(e.target.value))}
              />
              <Button size="sm" variant="ghost" onClick={() => remove(l.variantId)}>
                Remove
              </Button>
            </div>
          </div>
        ))}
      </div>
      <aside className="h-fit space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <p className="flex justify-between">
          <span>Subtotal</span>
          <strong>{formatMoney(subtotal, currency)}</strong>
        </p>
        <p className="text-xs text-slate-500">
          Final prices, tax, delivery and stock are confirmed by the store at checkout.
        </p>
        <Link
          href="/checkout"
          className="block rounded-md bg-slate-900 py-2 text-center text-sm font-medium text-white"
        >
          Checkout
        </Link>
      </aside>
    </div>
  );
}
