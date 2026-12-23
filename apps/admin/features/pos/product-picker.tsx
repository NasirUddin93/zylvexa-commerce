'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type PosProductDto, type PosSessionDto } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { cn, EmptyState, ErrorState, Input, LoadingState } from '@zylvexa/ui';
import { type RefObject, useState } from 'react';
import { flushSync } from 'react-dom';
import { Pagination } from '@/components/pagination';
import { useDebounced } from '@/hooks/use-debounced';
import { api, errorMessage } from '@/lib/api-client';

const soldOut = (p: PosProductDto) => p.available !== null && p.available <= 0;

/**
 * Finds products by typing or scanning. A scanner types the barcode and presses Enter, so the
 * box is emptied at once for the next scan while the code is looked up.
 */
export function ProductPicker({
  session,
  inputRef,
  onPick,
}: {
  session: PosSessionDto;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Returns why the product cannot be added, if it cannot. */
  onPick: (product: PosProductDto) => string | undefined;
}) {
  const { warehouseId, currency } = session;
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string>();
  const search = useDebounced(term.trim());
  const products = useQuery({
    queryKey: ['pos', 'products', warehouseId, search, page],
    queryFn: () =>
      api.list<PosProductDto>('/pos/products', { warehouseId, search, page, pageSize: 24 }),
    placeholderData: keepPreviousData,
  });

  const changeTerm = (value: string) => {
    setTerm(value);
    setPage(1);
  };
  const pick = (product: PosProductDto) => {
    const name = `${product.productName} · ${product.variantName}`;
    setNotice(soldOut(product) ? `${name} is out of stock` : onPick(product));
  };
  const lookUp = async (code: string) => {
    changeTerm('');
    try {
      const { items } = await api.list<PosProductDto>('/pos/products', { warehouseId, code });
      const match = items.find((p) => p.barcode === code) ?? items[0];
      if (match) return pick(match);
      setNotice(`No product has the code "${code}"`);
      // Not a code, so search for it as a name, unless the next scan has already started. The
      // text must be on screen before it is selected, so that the next scan replaces it.
      if (inputRef.current?.value === '') {
        flushSync(() => changeTerm(code));
        inputRef.current?.select();
      }
    } catch (err) {
      setNotice(`"${code}" was not added. ${errorMessage(err)}`);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const code = term.trim();
          if (code) void lookUp(code);
        }}
      >
        <Input
          ref={inputRef}
          autoFocus
          autoComplete="off"
          maxLength={64}
          aria-label="Scan a barcode or search products"
          placeholder="Scan a barcode, or search by name or SKU"
          className="h-11 text-base"
          value={term}
          onChange={(e) => changeTerm(e.target.value)}
        />
      </form>
      <p role="status" className={cn('text-sm text-red-700', !notice && 'sr-only')}>
        {notice}
      </p>
      {products.isLoading ? (
        <LoadingState />
      ) : products.error ? (
        <ErrorState message={errorMessage(products.error)} />
      ) : !products.data?.items.length ? (
        <EmptyState title="No products found" />
      ) : (
        <>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
            {products.data.items.map((p) => (
              <li key={p.variantId}>
                <button
                  type="button"
                  disabled={soldOut(p)}
                  className="flex h-full w-full flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left text-sm shadow-sm hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:opacity-50"
                  onClick={() => pick(p)}
                >
                  <span>
                    <span className="block font-medium text-slate-900">{p.productName}</span>
                    <span className="block text-xs text-slate-500">
                      {p.variantName} · {p.sku}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="font-medium tabular-nums">
                      {formatMoney(p.price, currency)}
                    </span>
                    {p.available === null ? null : (
                      <span className="text-xs text-slate-500">
                        {soldOut(p) ? 'Out of stock' : `${p.available} left`}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Pagination meta={products.data.meta} onPage={setPage} />
        </>
      )}
    </div>
  );
}
