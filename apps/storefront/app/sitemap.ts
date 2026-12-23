import type { MetadataRoute } from 'next';
import { getCategories, getProducts, getStore } from '@/lib/api';
import { siteOrigin } from '@/lib/seo';

const PAGE_SIZE = 60;
/** 3,000 products, newest first. Keeps one request from flooding the API. */
const MAX_PAGES = 50;
const PARALLEL = 5;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!(await getStore())) return [];
  const [origin, categories, first] = await Promise.all([
    siteOrigin(),
    getCategories(),
    getProducts({ page: 1, pageSize: PAGE_SIZE }),
  ]);
  const products = [...first.items];
  const lastPage = Math.min(first.meta?.totalPages ?? 1, MAX_PAGES);
  for (let page = 2; page <= lastPage; page += PARALLEL) {
    const batch = Array.from({ length: Math.min(PARALLEL, lastPage - page + 1) }, (_, i) =>
      getProducts({ page: page + i, pageSize: PAGE_SIZE }),
    );
    for (const { items } of await Promise.all(batch)) products.push(...items);
  }
  const paths = [
    '/',
    '/products',
    ...categories.map((c) => `/categories/${c.slug}`),
    ...products.map((p) => `/products/${p.slug}`),
  ];
  // A product added while the pages were read can shift another onto two of them.
  return [...new Set(paths)].map((path) => ({ url: origin + path }));
}
