'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { MAX_QUANTITY } from './limits';

export interface CartLine {
  variantId: string;
  productName: string;
  variantName: string;
  slug: string;
  /** Display only. The server recalculates prices, tax and stock at checkout. */
  price: string;
  currency: string;
  quantity: number;
}

interface CartState {
  lines: CartLine[];
  add: (line: Omit<CartLine, 'quantity'>, quantity?: number) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (line, quantity = 1) =>
        set((s) => {
          const existing = s.lines.find((l) => l.variantId === line.variantId);
          return existing
            ? {
                lines: s.lines.map((l) =>
                  l.variantId === line.variantId
                    ? { ...l, quantity: Math.min(l.quantity + quantity, MAX_QUANTITY) }
                    : l,
                ),
              }
            : { lines: [...s.lines, { ...line, quantity }] };
        }),
      setQuantity: (variantId, quantity) =>
        set((s) => ({
          lines: s.lines.map((l) =>
            l.variantId === variantId
              ? { ...l, quantity: Math.max(1, Math.min(quantity, MAX_QUANTITY)) }
              : l,
          ),
        })),
      remove: (variantId) =>
        set((s) => ({ lines: s.lines.filter((l) => l.variantId !== variantId) })),
      clear: () => set({ lines: [] }),
    }),
    // localStorage is per origin, and each store has its own subdomain, so carts never mix across tenants.
    { name: 'zylvexa-cart' },
  ),
);
