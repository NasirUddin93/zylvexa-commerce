'use client';

import { formatMoney, subtractDecimal } from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  FieldError,
  Input,
} from '@zylvexa/ui';
import { useState } from 'react';
import { MAX_QUANTITY, type priceCart, useCart } from './cart-store';

type PricedCart = ReturnType<typeof priceCart>;

/** Commits on Enter or when left; anything that is not a usable quantity is put back. */
function QuantityInput({
  label,
  value,
  onChange,
  onDone,
}: {
  label: string;
  value: number;
  onChange: (quantity: number) => void;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const quantity = /^\d{1,7}$/.test(draft?.trim() ?? '') ? Number(draft) : 0;
    if (quantity >= 1 && quantity <= MAX_QUANTITY) onChange(quantity);
    setDraft(null);
  };
  return (
    <Input
      aria-label={label}
      inputMode="numeric"
      autoComplete="off"
      className="h-8 w-14 px-1 text-center tabular-nums"
      value={draft ?? value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone();
      }}
    />
  );
}

export function TotalLines({
  totals,
  currency,
}: {
  totals: PricedCart['totals'];
  currency: string;
}) {
  return (
    <dl className="space-y-1 text-sm">
      {[
        { label: 'Subtotal', value: totals.subtotal },
        { label: 'Discount', value: totals.discountTotal },
        { label: 'Tax', value: totals.taxTotal },
      ].map((t) => (
        <div key={t.label} className="flex justify-between text-slate-600">
          <dt>{t.label}</dt>
          <dd className="tabular-nums">{formatMoney(t.value, currency)}</dd>
        </div>
      ))}
      <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-semibold">
        <dt>Total</dt>
        <dd className="tabular-nums">{formatMoney(totals.total, currency)}</dd>
      </div>
    </dl>
  );
}

/** `onEdited` returns the focus to the search box, so a scan never lands on a button or field. */
export function CartPanel({
  cart,
  currency,
  canDiscount,
  onEdited,
  onPay,
}: {
  cart: PricedCart;
  currency: string;
  canDiscount: boolean;
  onEdited: () => void;
  onPay: () => void;
}) {
  const { update, remove, clear } = useCart();

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Cart</CardTitle>
        {cart.lines.length ? (
          <Button size="sm" variant="ghost" onClick={() => (clear(), onEdited())}>
            Clear
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {!cart.lines.length ? (
          <EmptyState title="Nothing added yet" description="Scan or choose a product to start." />
        ) : (
          <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto">
            {cart.lines.map(({ line: l, amounts, discountError }) => {
              const name = `${l.productName} · ${l.variantName}`;
              const setQuantity = (quantity: number) => update(l.variantId, { quantity });
              return (
                <li key={l.variantId} className="space-y-2 py-3 pr-1 first:pt-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-slate-900">{name}</p>
                      <p className="text-xs text-slate-500">
                        {formatMoney(l.price, currency)} each
                      </p>
                    </div>
                    <p className="whitespace-nowrap text-sm font-medium tabular-nums">
                      {formatMoney(
                        subtractDecimal(amounts.subtotal, amounts.discountTotal),
                        currency,
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`One less ${name}`}
                      disabled={l.quantity <= 1}
                      onClick={() => (setQuantity(l.quantity - 1), onEdited())}
                    >
                      −
                    </Button>
                    <QuantityInput
                      label={`Quantity of ${name}`}
                      value={l.quantity}
                      onChange={setQuantity}
                      onDone={onEdited}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`One more ${name}`}
                      disabled={l.quantity >= MAX_QUANTITY}
                      onClick={() => (setQuantity(l.quantity + 1), onEdited())}
                    >
                      +
                    </Button>
                    {canDiscount ? (
                      <Input
                        aria-label={`Discount on ${name}`}
                        placeholder="Discount"
                        inputMode="decimal"
                        autoComplete="off"
                        className="h-8 w-24"
                        value={l.discount}
                        onChange={(e) => update(l.variantId, { discount: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onEdited();
                        }}
                      />
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto text-red-700"
                      aria-label={`Remove ${name}`}
                      onClick={() => (remove(l.variantId), onEdited())}
                    >
                      Remove
                    </Button>
                  </div>
                  <FieldError message={discountError} />
                  {l.gone ? (
                    <FieldError message="No longer for sale. Remove it to continue." />
                  ) : l.available !== null && l.quantity > l.available ? (
                    <p className="text-xs text-amber-700">
                      {l.available > 0 ? `Only ${l.available} in stock` : 'Out of stock'}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        <TotalLines totals={cart.totals} currency={currency} />
        <Button size="lg" className="w-full" disabled={!cart.ready} onClick={onPay}>
          Take payment
        </Button>
      </CardContent>
    </Card>
  );
}
