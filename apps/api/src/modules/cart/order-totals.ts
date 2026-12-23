import {
  addDecimal,
  currencyScale,
  type LineAmounts,
  roundMoney,
  sumLines,
} from '@zylvexa/shared-utils';

/**
 * Totals of a cart or an order: the line totals plus the store's flat delivery fee, which is not
 * taxed. Nothing to deliver means no fee.
 */
export function orderTotals(lines: LineAmounts[], deliveryFee: string, currency: string) {
  const goods = sumLines(lines, currency);
  const fee = roundMoney(lines.length > 0 ? deliveryFee : '0', currency);
  return {
    ...goods,
    deliveryFee: fee,
    total: addDecimal(goods.total, fee, currencyScale(currency)),
  };
}
