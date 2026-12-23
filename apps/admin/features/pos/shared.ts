import { type QueryClient } from '@tanstack/react-query';
import { compareDecimal, roundMoney } from '@zylvexa/shared-utils';

export const AMOUNT_HINT = 'Use a number like 1250.00';

/** Normalizes a typed amount, or returns null when it is not a valid amount in this currency. */
export function parseMoney(input: string, currency: string): string | null {
  const value = input.trim();
  if (!/^\d{1,15}(\.\d{1,4})?$/.test(value)) return null;
  const rounded = roundMoney(value, currency);
  return compareDecimal(rounded, value) === 0 ? rounded : null;
}

/** Sales change stock, so inventory screens must refresh too. */
export function refreshPos(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['pos'] }),
    queryClient.invalidateQueries({ queryKey: ['inventory'] }),
  ]);
}
