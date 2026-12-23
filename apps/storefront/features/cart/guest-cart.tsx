'use client';

import { addDecimal, formatMoney, multiplyDecimal } from '@zylvexa/shared-utils';
import { Button } from '@zylvexa/ui';
import { useEffect, useState } from 'react';
import { CartLayout, CartRow, CheckoutLink, CLOSED, EmptyCart } from './cart-layout';
import { useCart } from './cart-store';
import { MAX_QUANTITY } from './limits';
import { QuantityField } from './quantity-field';

/** The cart of a visitor who is not signed in. It lives in the browser. */
export function GuestCart({ acceptsOrders }: { acceptsOrders: boolean }) {
  const { lines, setQuantity, remove } = useCart();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  if (!lines.length) return <EmptyCart />;

  const subtotal = lines.reduce(
    (sum, l) => addDecimal(sum, multiplyDecimal(l.price, l.quantity)),
    '0',
  );
  return (
    <CartLayout
      lines={lines.map((l) => (
        <CartRow
          key={l.variantId}
          slug={l.slug}
          name={l.productName}
          detail={`${l.variantName} · ${formatMoney(l.price, l.currency)}`}
        >
          <QuantityField
            label={l.productName}
            value={l.quantity}
            max={MAX_QUANTITY}
            onChange={(quantity) => setQuantity(l.variantId, quantity)}
          />
          <Button size="sm" variant="ghost" onClick={() => remove(l.variantId)}>
            Remove
          </Button>
        </CartRow>
      ))}
      summary={
        <>
          <p className="flex justify-between">
            <span>Subtotal</span>
            <strong>{formatMoney(subtotal, lines[0].currency)}</strong>
          </p>
          <p className="text-xs text-slate-500">
            Final prices, tax, delivery and stock are confirmed at checkout.
          </p>
          {acceptsOrders ? <CheckoutLink /> : <p className="text-sm">{CLOSED}</p>}
        </>
      }
    />
  );
}
