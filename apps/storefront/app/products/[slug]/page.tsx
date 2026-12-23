import { formatMoney } from '@zylvexa/shared-utils';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AddToCart } from '@/features/cart/add-to-cart';
import { getProduct, getStore } from '@/lib/api';
import { getCart } from '@/lib/customer';
import { siteOrigin } from '@/lib/seo';

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const [product, store] = await Promise.all([getProduct((await params).slug), getStore()]);
  if (!product || !store) return { title: 'Product not found' };
  const description = product.description?.slice(0, 160) ?? `Buy ${product.name}`;
  return {
    title: product.name,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      type: 'website',
      siteName: store.name,
      url: `/products/${product.slug}`,
      title: product.name,
      description,
      images: product.images.map((i) => i.url),
    },
  };
}

export default async function ProductPage({ params }: Params) {
  const [product, store, cart] = await Promise.all([
    getProduct((await params).slug),
    getStore(),
    getCart(),
  ]);
  if (!product || !store) notFound();
  const first = product.variants[0];
  const origin = await siteOrigin();

  // schema.org Product structured data for search engines. "<" is escaped so no text can close the script tag.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description ?? undefined,
    image: product.images.map((i) => i.url),
    sku: first?.sku,
    brand: product.brand ? { '@type': 'Brand', name: product.brand.name } : undefined,
    offers: product.variants.map((v) => ({
      '@type': 'Offer',
      sku: v.sku,
      price: v.price,
      priceCurrency: v.currency,
      availability: v.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `${origin}/products/${product.slug}`,
      seller: { '@type': 'Organization', name: store.name },
    })),
  };

  return (
    <article className="grid gap-8 md:grid-cols-2">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <div className="flex aspect-square items-center justify-center rounded-lg bg-slate-100 text-slate-400">
        {product.images[0] ? (
          <img
            src={product.images[0].url}
            alt={product.images[0].alt ?? product.name}
            className="h-full w-full rounded-lg object-cover"
          />
        ) : (
          'No image'
        )}
      </div>
      <div className="space-y-4">
        {product.category ? (
          <Link
            href={`/categories/${product.category.slug}`}
            className="text-sm text-slate-500 underline"
          >
            {product.category.name}
          </Link>
        ) : null}
        <h1 className="text-3xl font-bold">{product.name}</h1>
        {first ? (
          <p className="text-2xl font-semibold">{formatMoney(first.price, first.currency)}</p>
        ) : null}
        {store.acceptsOrders ? (
          <AddToCart
            productName={product.name}
            slug={product.slug}
            variants={product.variants}
            signedIn={cart !== null}
          />
        ) : (
          <p className="text-sm text-slate-500">This store does not sell online yet.</p>
        )}
        {product.description ? (
          <p className="whitespace-pre-line text-slate-700">{product.description}</p>
        ) : null}
      </div>
    </article>
  );
}
