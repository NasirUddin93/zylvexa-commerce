'use client';

import { useEffect, useState } from 'react';
import { useCart } from './cart-store';

export function CartCount() {
  const count = useCart((s) => s.lines.reduce((n, l) => n + l.quantity, 0));
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <span aria-label="items in cart">Cart{mounted && count ? ` (${count})` : ''}</span>;
}
