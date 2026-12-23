import type { Metadata } from 'next';
import { CustomerCart } from '@/features/cart/customer-cart';
import { GuestCart } from '@/features/cart/guest-cart';
import { getStore } from '@/lib/api';
import { getCart } from '@/lib/customer';

export const metadata: Metadata = { title: 'Cart', robots: { index: false } };

export default async function CartPage() {
  const [store, cart] = await Promise.all([getStore(), getCart()]);
  return cart ? (
    <CustomerCart cart={cart} />
  ) : (
    <GuestCart acceptsOrders={store?.acceptsOrders ?? false} />
  );
}
