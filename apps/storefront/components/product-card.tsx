import { formatMoney } from '@zylvexa/shared-utils';
import Link from 'next/link';
import type { PublicProduct } from '@/lib/api';

export function ProductCard({ product }: { product: PublicProduct }) {
  const v = product.variants[0];
  const inStock = product.variants.some((x) => x.inStock);
  return (
    <Link
      href={`/products/${product.slug}`}
      className="group block overflow-hidden rounded-lg border border-slate-200 bg-white hover:shadow-md"
    >
      <div className="flex aspect-square items-center justify-center bg-slate-100 text-slate-400">
        {product.images[0] ? (
          <img
            src={product.images[0].url}
            alt={product.images[0].alt ?? product.name}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <span className="text-sm">No image</span>
        )}
      </div>
      <div className="space-y-1 p-3">
        <p className="line-clamp-2 font-medium group-hover:underline">{product.name}</p>
        {v ? <p className="text-sm font-semibold">{formatMoney(v.price, v.currency)}</p> : null}
        {!inStock ? <p className="text-xs text-red-600">Out of stock</p> : null}
      </div>
    </Link>
  );
}

export function ProductGrid({ products }: { products: PublicProduct[] }) {
  if (!products.length)
    return <p className="py-10 text-center text-slate-500">No products found.</p>;
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}
