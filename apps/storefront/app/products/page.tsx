import type { Metadata } from 'next';
import { Pager } from '@/components/pager';
import { ProductGrid } from '@/components/product-card';
import { getProducts } from '@/lib/api';

export const metadata: Metadata = { title: 'All products' };

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  const { items, meta } = await getProducts({ page: Number(page) || 1, pageSize: 24 });
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">All products</h1>
      <ProductGrid products={items} />
      <Pager meta={meta} basePath="/products" />
    </>
  );
}
