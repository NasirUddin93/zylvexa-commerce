'use client';

import { Button, Select } from '@zylvexa/ui';
import { formatMoney } from '@zylvexa/shared-utils';
import { useState, useTransition } from 'react';
import { FormMessage } from '@/components/form-message';
import type { FormResult } from '@/lib/form-result';
import { addToCart } from './actions';
import { useCart } from './cart-store';

interface Variant {
  id: string;
  name: string;
  price: string;
  currency: string;
  inStock: boolean;
}

/** Fills the customer's cart on the server, or a visitor's cart in the browser. */
export function AddToCart({
  productName,
  slug,
  variants,
  signedIn,
}: {
  productName: string;
  slug: string;
  variants: Variant[];
  signedIn: boolean;
}) {
  const add = useCart((s) => s.add);
  const [variantId, setVariantId] = useState(
    variants.find((v) => v.inStock)?.id ?? variants[0]?.id,
  );
  const [result, setResult] = useState<FormResult>({});
  const [pending, start] = useTransition();
  const variant = variants.find((v) => v.id === variantId);
  if (!variant) return null;

  return (
    <div className="space-y-3">
      {variants.length > 1 ? (
        <Select
          aria-label="Option"
          value={variantId}
          onChange={(e) => setVariantId(e.target.value)}
        >
          {variants.map((v) => (
            <option key={v.id} value={v.id} disabled={!v.inStock}>
              {v.name} — {formatMoney(v.price, v.currency)} {v.inStock ? '' : '(out of stock)'}
            </option>
          ))}
        </Select>
      ) : null}
      <Button
        size="lg"
        disabled={!variant.inStock || pending}
        onClick={() => {
          if (signedIn) {
            start(async () =>
              setResult(
                await addToCart(variant.id).catch(() => ({
                  error: 'The product could not be added. Try again.',
                })),
              ),
            );
            return;
          }
          add({
            variantId: variant.id,
            productName,
            variantName: variant.name,
            slug,
            price: variant.price,
            currency: variant.currency,
          });
          setResult({ ok: true });
        }}
      >
        {!variant.inStock ? 'Out of stock' : result.ok ? 'Added to cart ✓' : 'Add to cart'}
      </Button>
      <FormMessage result={result} />
    </div>
  );
}
