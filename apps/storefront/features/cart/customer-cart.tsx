'use client';

import type { CartDto, CartIssue } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { Button } from '@zylvexa/ui';
import { useState, useTransition } from 'react';
import { FormMessage } from '@/components/form-message';
import { Totals } from '@/components/totals';
import type { FormResult } from '@/lib/form-result';
import { removeFromCart, setQuantity } from './actions';
import { CartLayout, CartRow, CheckoutLink, CLOSED, EmptyCart } from './cart-layout';
import { MAX_QUANTITY } from './limits';
import { QuantityField } from './quantity-field';

const ISSUES: Record<CartIssue, string> = {
  UNAVAILABLE: 'No longer sold. Remove it to continue.',
  INSUFFICIENT_STOCK: 'Not enough in stock. Lower the quantity or remove it.',
};

/** The cart of a signed-in customer. It lives on the server, which prices it on every request. */
export function CustomerCart({ cart }: { cart: CartDto }) {
  const [result, setResult] = useState<FormResult>({});
  const [pending, start] = useTransition();
  const run = (action: () => Promise<FormResult>) =>
    start(async () =>
      setResult(
        await action().catch(() => ({ error: 'The cart could not be changed. Try again.' })),
      ),
    );
  if (!cart.items.length) return <EmptyCart />;

  const hasIssues = cart.items.some((item) => item.issue);
  return (
    <CartLayout
      lines={cart.items.map((item) => (
        <CartRow
          key={item.variantId}
          slug={item.productSlug}
          name={item.productName}
          detail={`${item.variantName} · ${formatMoney(item.unitPrice, cart.currency)}`}
          issue={item.issue ? ISSUES[item.issue] : undefined}
        >
          {item.issue === 'UNAVAILABLE' ? null : (
            <QuantityField
              label={item.productName}
              value={item.quantity}
              max={MAX_QUANTITY}
              disabled={pending}
              onChange={(quantity) => run(() => setQuantity(item.variantId, quantity))}
            />
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => run(() => removeFromCart(item.variantId))}
          >
            Remove
          </Button>
        </CartRow>
      ))}
      summary={
        <>
          <Totals totals={cart} />
          {cart.deliveryZones.length ? (
            <p className="text-xs text-slate-500">
              The delivery fee depends on your address. You see it at checkout.
            </p>
          ) : null}
          <FormMessage result={result} />
          {cart.canCheckout ? (
            <CheckoutLink />
          ) : (
            <p className="text-sm">
              {hasIssues ? 'Fix the marked products to check out.' : CLOSED}
            </p>
          )}
        </>
      }
    />
  );
}
