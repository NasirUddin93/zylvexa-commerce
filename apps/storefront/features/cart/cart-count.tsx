'use client';

import { useEffect, useState } from 'react';
import { useCart } from './cart-store';

/** `count` is the size of a signed-in customer's cart. Null: count the visitor's cart in the browser. */
export function CartCount({ count }: { count: number | null }) {
  const guestCount = useCart((s) => s.lines.reduce((n, l) => n + l.quantity, 0));
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const shown = count ?? (mounted ? guestCount : 0);
  return <span aria-label="items in cart">Cart{shown ? ` (${shown})` : ''}</span>;
}
