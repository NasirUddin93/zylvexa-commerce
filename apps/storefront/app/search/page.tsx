import type { Metadata } from 'next';
import { Pager } from '@/components/pager';
import { ProductGrid } from '@/components/product-card';
import { getProducts } from '@/lib/api';
import { parsePage } from '@/lib/seo';

export const metadata: Metadata = { title: 'Search', robots: { index: false } };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { q = '', page } = await searchParams;
  const query = q.slice(0, 100);
  const { items, meta } = query
    ? await getProducts({ search: query, page: parsePage(page), pageSize: 24 })
    : { items: [], meta: null };
  return (
    <>
      <form className="mb-6 flex gap-2">
        <input
          name="q"
          defaultValue={query}
          aria-label="Search"
          placeholder="Search products…"
          className="w-full max-w-md rounded-md border border-slate-300 px-3 py-2"
        />
        <button className="rounded-md bg-slate-900 px-4 text-sm text-white">Search</button>
      </form>
      {query ? <h1 className="mb-4 text-lg">Results for “{query}”</h1> : null}
      {query ? <ProductGrid products={items} /> : null}
      <Pager meta={meta} basePath="/search" params={{ q: query }} />
    </>
  );
}
