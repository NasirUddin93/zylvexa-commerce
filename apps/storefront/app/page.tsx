import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductGrid } from '@/components/product-card';
import { getCategories, getProducts, getStore } from '@/lib/api';

export const metadata: Metadata = { alternates: { canonical: '/' } };

export default async function HomePage() {
  const store = await getStore();
  if (!store) return null;
  const [{ items }, categories] = await Promise.all([
    getProducts({ pageSize: 8 }),
    getCategories(),
  ]);
  return (
    <div className="space-y-10">
      <section className="rounded-xl bg-slate-900 px-8 py-12 text-white">
        <h1 className="text-3xl font-bold">Welcome to {store.name}</h1>
        <p className="mt-2 text-slate-300">Fresh arrivals, fair prices, delivered to your door.</p>
        <Link
          href="/products"
          className="mt-6 inline-block rounded-md bg-white px-5 py-2 text-sm font-medium text-slate-900"
        >
          Shop all products
        </Link>
      </section>
      {categories.length ? (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Categories</h2>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <Link
                key={c.id}
                href={`/categories/${c.slug}`}
                className="rounded-full border border-slate-300 bg-white px-3 py-1 text-sm hover:bg-slate-100"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      <section>
        <h2 className="mb-3 text-lg font-semibold">New arrivals</h2>
        <ProductGrid products={items} />
      </section>
    </div>
  );
}
