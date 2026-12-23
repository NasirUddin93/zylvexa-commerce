import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Pager } from '@/components/pager';
import { ProductGrid } from '@/components/product-card';
import { getCategories, getProducts, getStore } from '@/lib/api';
import { assertPageExists, pageCanonical, parsePage } from '@/lib/seo';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, query, store] = await Promise.all([params, searchParams, getStore()]);
  const category = (await getCategories()).find((c) => c.slug === slug);
  if (!category || !store) return { title: 'Category not found' };
  return {
    title: category.name,
    description: `Shop ${category.name} at ${store.name}`,
    alternates: { canonical: pageCanonical(`/categories/${slug}`, parsePage(query.page)) },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = parsePage(query.page);
  const category = (await getCategories()).find((c) => c.slug === slug);
  if (!category) notFound();
  const { items, meta } = await getProducts({ category: slug, page, pageSize: 24 });
  assertPageExists(meta, page);
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">{category.name}</h1>
      <ProductGrid products={items} />
      <Pager meta={meta} basePath={`/categories/${slug}`} />
    </>
  );
}
