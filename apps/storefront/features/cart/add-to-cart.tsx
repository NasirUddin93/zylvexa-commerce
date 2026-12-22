'use client';

import { Button, Select } from '@zylvexa/ui';
import { formatMoney } from '@zylvexa/shared-utils';
import { useState } from 'react';
import { useCart } from './cart-store';

interface Variant {
  id: string;
  name: string;
  price: string;
  currency: string;
  inStock: boolean;
}

export function AddToCart({
  productName,
  slug,
  variants,
}: {
  productName: string;
  slug: string;
  variants: Variant[];
}) {
  const add = useCart((s) => s.add);
  const [variantId, setVariantId] = useState(
    variants.find((v) => v.inStock)?.id ?? variants[0]?.id,
  );
  const [added, setAdded] = useState(false);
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
        disabled={!variant.inStock}
        onClick={() => {
          add({
            variantId: variant.id,
            productName,
            variantName: variant.name,
            slug,
            price: variant.price,
            currency: variant.currency,
          });
          setAdded(true);
        }}
      >
        {!variant.inStock ? 'Out of stock' : added ? 'Added to cart ✓' : 'Add to cart'}
      </Button>
    </div>
  );
}
