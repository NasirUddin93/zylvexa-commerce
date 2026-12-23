import type { Metadata } from 'next';
import { Pager } from '@/components/pager';
import { ProductGrid } from '@/components/product-card';
import { getProducts } from '@/lib/api';
import { assertPageExists, pageCanonical, parsePage } from '@/lib/seo';

type Props = { searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const page = parsePage((await searchParams).page);
  return { title: 'All products', alternates: { canonical: pageCanonical('/products', page) } };
}

export default async function ProductsPage({ searchParams }: Props) {
  const page = parsePage((await searchParams).page);
  const { items, meta } = await getProducts({ page, pageSize: 24 });
  assertPageExists(meta, page);
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">All products</h1>
      <ProductGrid products={items} />
      <Pager meta={meta} basePath="/products" />
    </>
  );
}
