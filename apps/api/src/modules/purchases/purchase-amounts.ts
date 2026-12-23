import {
  addDecimal,
  compareDecimal,
  currencyScale,
  multiplyDecimal,
  percentOfDecimal,
  roundMoney,
} from '@zylvexa/shared-utils';
import { AppException } from '../../common/errors/app.exception';

/** Largest amount that fits NUMERIC(19,4). */
const MAX_AMOUNT = '999999999999999';

export interface CostLine {
  quantity: number;
  unitCost: string;
  taxRate: string;
}

export interface Amounts {
  subtotal: string;
  taxTotal: string;
}

/** Line amounts are rounded to the currency precision, so document totals are exact sums. */
export function lineAmounts(line: CostLine, currency: string): Amounts {
  const subtotal = roundMoney(multiplyDecimal(line.unitCost, line.quantity), currency);
  return {
    subtotal,
    taxTotal: percentOfDecimal(subtotal, line.taxRate, currencyScale(currency)),
  };
}

export function documentTotals(lines: Amounts[], currency: string): Amounts & { total: string } {
  const scale = currencyScale(currency);
  const sum = (key: keyof Amounts) =>
    lines.reduce((acc, line) => addDecimal(acc, line[key], scale), '0');
  const subtotal = sum('subtotal');
  const taxTotal = sum('taxTotal');
  const total = addDecimal(subtotal, taxTotal, scale);
  if (compareDecimal(total, MAX_AMOUNT) > 0) {
    throw AppException.badRequest('The total amount is too large');
  }
  return { subtotal, taxTotal, total };
}

/** Prices every line and returns them together with the document totals. */
export function priceLines<T extends CostLine>(lines: T[], currency: string) {
  const priced = lines.map((line) => ({ ...line, ...lineAmounts(line, currency) }));
  return { lines: priced, totals: documentTotals(priced, currency) };
}
