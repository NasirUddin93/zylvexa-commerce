import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CartCount } from '@/features/cart/cart-count';
import { getStore } from '@/lib/api';
import { getCart } from '@/lib/customer';
import { siteOrigin } from '@/lib/seo';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const store = await getStore();
  if (!store) return { title: 'Store not found', robots: { index: false } };
  return {
    // Makes canonical and social media links absolute, on the address the store is visited at.
    metadataBase: new URL(await siteOrigin()),
    title: { default: store.name, template: `%s · ${store.name}` },
    description: `Shop online at ${store.name}`,
    openGraph: { type: 'website', siteName: store.name },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const store = await getStore();
  const cart = store ? await getCart() : null;
  return (
    <html lang="en">
      <body>
        {store ? (
          <>
            <header className="border-b border-slate-200 bg-white">
              <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
                <Link href="/" className="text-lg font-bold">
                  {store.name}
                </Link>
                <form action="/search" className="hidden flex-1 sm:block">
                  <input
                    name="q"
                    aria-label="Search products"
                    placeholder="Search products…"
                    className="w-full max-w-md rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </form>
                <nav aria-label="Main" className="flex gap-4 text-sm">
                  <Link href="/products">Products</Link>
                  <Link href={cart ? '/account' : '/login'}>{cart ? 'Account' : 'Sign in'}</Link>
                  <Link href="/cart">
                    <CartCount
                      count={cart ? cart.items.reduce((n, i) => n + i.quantity, 0) : null}
                    />
                  </Link>
                </nav>
              </div>
            </header>
            <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
            <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500">
              © {store.name} · Powered by Zylvexa Commerce ·{' '}
              <Link href="/track-order" className="underline">
                Track an order
              </Link>
            </footer>
          </>
        ) : (
          <main className="flex min-h-screen items-center justify-center p-6 text-center">
            <div className="max-w-md space-y-2">
              <h1 className="text-xl font-semibold">Store not found</h1>
              <p className="text-sm text-slate-500">
                Stores are served from their own address, e.g.{' '}
                <code>
                  your-store.{process.env.NEXT_PUBLIC_STOREFRONT_ROOT_DOMAIN ?? 'localhost'}
                </code>
                {process.env.NODE_ENV !== 'production' ? ':3200 in development' : ''}.
              </p>
            </div>
          </main>
        )}
      </body>
    </html>
  );
}
