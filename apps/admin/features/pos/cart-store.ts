'use client';

import { type PosPaymentMethod, type PosProductDto } from '@zylvexa/contracts';
import { compareDecimal, priceLine, sumLines } from '@zylvexa/shared-utils';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { newIdempotencyKey } from '@/lib/api-client';
import { AMOUNT_HINT, parseMoney } from '@/lib/money';

/** API limits for one sale. */
export const MAX_LINES = 200;
export const MAX_QUANTITY = 1_000_000;

export interface CartLine extends PosProductDto {
  quantity: number;
  /** Amount off the whole line, as typed. */
  discount: string;
  /** The product was archived or deactivated after it was added. */
  gone?: boolean;
}

export interface SaleBody {
  expectedTotal: string;
  note?: string;
  items: { variantId: string; quantity: number; discount?: string }[];
  payments: { method: PosPaymentMethod; amount: string; reference?: string }[];
}

interface CartState {
  sessionId: string | null;
  lines: CartLine[];
  /**
   * A sale that was sent and has no answer yet. It is kept through a reload, because sending it
   * again with the same key is the only way to finish it without charging twice.
   */
  attempt: { key: string; body: SaleBody } | null;
  /** Keeps the cart of this session and drops one left over from another. */
  start: (sessionId: string) => void;
  /** Adds one unit and takes over the latest price and stock. */
  add: (product: PosProductDto) => void;
  update: (variantId: string, patch: Partial<Pick<CartLine, 'quantity' | 'discount'>>) => void;
  remove: (variantId: string) => void;
  /** Applies current prices and stock; lines missing from `products` can no longer be sold. */
  sync: (products: PosProductDto[]) => void;
  /** The unanswered sale if there is one, else a new attempt. Never replaces a key in use. */
  begin: (body: SaleBody) => { key: string; body: SaleBody };
  dropAttempt: () => void;
  clear: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      sessionId: null,
      lines: [],
      attempt: null,
      start: (sessionId) =>
        set((s) => (s.sessionId === sessionId ? s : { sessionId, lines: [], attempt: null })),
      add: (product) =>
        set((s) => {
          const existing = s.lines.find((l) => l.variantId === product.variantId);
          if (!existing) return { lines: [...s.lines, { ...product, quantity: 1, discount: '' }] };
          const quantity = Math.min(existing.quantity + 1, MAX_QUANTITY);
          return {
            lines: s.lines.map((l) =>
              l === existing ? { ...l, ...product, quantity, gone: false } : l,
            ),
          };
        }),
      update: (variantId, patch) =>
        set((s) => ({
          lines: s.lines.map((l) => (l.variantId === variantId ? { ...l, ...patch } : l)),
        })),
      remove: (variantId) =>
        set((s) => ({ lines: s.lines.filter((l) => l.variantId !== variantId) })),
      sync: (products) =>
        set((s) => {
          const latest = new Map(products.map((p) => [p.variantId, p]));
          return {
            lines: s.lines.map((l) => ({
              ...l,
              ...latest.get(l.variantId),
              gone: !latest.has(l.variantId),
            })),
          };
        }),
      begin: (body) => {
        const attempt = get().attempt ?? { key: newIdempotencyKey(), body };
        set({ attempt });
        return attempt;
      },
      dropAttempt: () => set({ attempt: null }),
      clear: () => set({ lines: [], attempt: null }),
    }),
    { name: 'zylvexa-pos-cart' },
  ),
);

/** Prices the cart with the server's formula. Lines with an error count without their discount. */
export function priceCart(lines: CartLine[], currency: string, canDiscount: boolean) {
  const priced = lines.map((line) => {
    const base = { unitPrice: line.price, quantity: line.quantity, taxRate: line.taxRate };
    const full = priceLine({ ...base, discount: '0' }, currency);
    const typed = canDiscount && line.discount.trim() ? line.discount : '0';
    const discount = parseMoney(typed, currency);
    const discountError =
      discount === null
        ? AMOUNT_HINT
        : compareDecimal(discount, full.subtotal) > 0
          ? 'More than the line amount'
          : undefined;
    const amounts =
      discount === null || discountError ? full : priceLine({ ...base, discount }, currency);
    return { line, amounts, discountError };
  });
  return {
    lines: priced,
    totals: sumLines(
      priced.map((p) => p.amounts),
      currency,
    ),
    ready: priced.length > 0 && priced.every((p) => !p.discountError && !p.line.gone),
  };
}
