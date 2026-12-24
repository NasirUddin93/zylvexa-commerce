'use client';

import { useQuery } from '@tanstack/react-query';
import { type ProductDto } from '@zylvexa/contracts';
import { Input } from '@zylvexa/ui';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api-client';

export interface VariantOption {
  variantId: string;
  sku: string;
  label: string;
  costPrice: string;
}

/** Finds stock-tracked products by name, SKU or barcode and adds the chosen variant. */
export function VariantSearch({
  excludeIds,
  onAdd,
}: {
  excludeIds: string[];
  onAdd: (variant: VariantOption) => void;
}) {
  const [search, setSearch] = useState('');
  const term = search.trim();
  const products = useQuery({
    queryKey: ['products', 'purchase-search', term],
    queryFn: () => api.list<ProductDto>('/products', { search: term, pageSize: 20 }),
    enabled: term.length > 0,
  });
  const options =
    products.data?.items
      .filter((p) => p.trackInventory && p.status !== 'ARCHIVED')
      .flatMap((p) =>
        p.variants
          .filter((v) => v.isActive && !excludeIds.includes(v.id))
          .map((v) => ({
            variantId: v.id,
            sku: v.sku,
            label: `${p.name} · ${v.name}`,
            costPrice: v.costPrice ?? '0',
          })),
      ) ?? [];

  return (
    <div className="space-y-2">
      <Input
        aria-label="Add product"
        placeholder="Add a product: search by name, SKU or barcode"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        // Enter must not submit the surrounding order form.
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault();
        }}
      />
      {term ? (
        <div className="max-h-56 overflow-y-auto rounded-md border border-slate-200">
          {products.error ? (
            <p className="p-3 text-sm text-red-700">{errorMessage(products.error)}</p>
          ) : products.isLoading ? (
            <p className="p-3 text-sm text-slate-500">Searching…</p>
          ) : !options.length ? (
            <p className="p-3 text-sm text-slate-500">No matching products to add</p>
          ) : (
            options.map((o) => (
              <button
                key={o.variantId}
                type="button"
                className="flex w-full justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none"
                onClick={() => (onAdd(o), setSearch(''))}
              >
                <span>{o.label}</span>
                <span className="font-mono text-xs text-slate-500">{o.sku}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
