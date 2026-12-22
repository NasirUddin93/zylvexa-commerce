import { notFound } from 'next/navigation';
import { Pager } from '@/components/pager';
import { ProductGrid } from '@/components/product-card';
import { getCategories, getProducts } from '@/lib/api';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const category = (await getCategories()).find((c) => c.slug === slug);
  return { title: category?.name ?? 'Category' };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const [{ slug }, { page }] = await Promise.all([params, searchParams]);
  const category = (await getCategories()).find((c) => c.slug === slug);
  if (!category) notFound();
  const { items, meta } = await getProducts({
    category: slug,
    page: Number(page) || 1,
    pageSize: 24,
  });
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">{category.name}</h1>
      <ProductGrid products={items} />
      <Pager meta={meta} basePath={`/categories/${slug}`} />
    </>
  );
}
