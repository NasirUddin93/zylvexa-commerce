import {
  addDecimal,
  currencyScale,
  multiplyDecimal,
  percentOfDecimal,
  roundMoney,
  shareOfDecimal,
  subtractDecimal,
} from './money';

export interface PriceableLine {
  /** Unit price before tax. */
  unitPrice: string;
  quantity: number;
  /** Percentage, e.g. "15" for 15% VAT. */
  taxRate: string;
  /** Amount off the whole line, before tax. */
  discount: string;
}

export interface LineAmounts {
  /** quantity × unitPrice, before discount and tax. */
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
}

/**
 * Prices one sale line. The API and the till both use this, so the total a cashier shows is the
 * total the server calculates. Amounts are rounded to the currency precision and tax is charged on
 * the discounted amount. Callers check that the discount is not larger than the subtotal.
 */
export function priceLine(line: PriceableLine, currency: string): LineAmounts {
  const scale = currencyScale(currency);
  const subtotal = roundMoney(multiplyDecimal(line.unitPrice, line.quantity), currency);
  const discountTotal = roundMoney(line.discount, currency);
  const net = subtractDecimal(subtotal, discountTotal, scale);
  return { subtotal, discountTotal, taxTotal: percentOfDecimal(net, line.taxRate, scale) };
}

/** Document totals are exact sums of the rounded lines: total = subtotal − discount + tax. */
export function sumLines(lines: LineAmounts[], currency: string): LineAmounts & { total: string } {
  const scale = currencyScale(currency);
  const sum = (key: keyof LineAmounts) =>
    lines.reduce((acc, line) => addDecimal(acc, line[key], scale), roundMoney('0', currency));
  const subtotal = sum('subtotal');
  const discountTotal = sum('discountTotal');
  const taxTotal = sum('taxTotal');
  const total = addDecimal(subtractDecimal(subtotal, discountTotal, scale), taxTotal, scale);
  return { subtotal, discountTotal, taxTotal, total };
}

/**
 * What a customer paid for `quantity` units of a sold line, of which `returned` units came back
 * earlier. The rounded amounts of all returns together are exactly the amounts of the line.
 */
export function returnedAmounts(
  line: LineAmounts & { quantity: number },
  returned: number,
  quantity: number,
  currency: string,
): { netTotal: string; taxTotal: string; total: string } {
  const scale = currencyScale(currency);
  const share = (amount: string) =>
    subtractDecimal(
      shareOfDecimal(amount, returned + quantity, line.quantity, scale),
      shareOfDecimal(amount, returned, line.quantity, scale),
      scale,
    );
  const netTotal = share(subtractDecimal(line.subtotal, line.discountTotal, scale));
  const taxTotal = share(line.taxTotal);
  return { netTotal, taxTotal, total: addDecimal(netTotal, taxTotal, scale) };
}
