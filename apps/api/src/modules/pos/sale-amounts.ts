import { type PosPaymentMethod } from '@zylvexa/contracts';
import {
  addDecimal,
  compareDecimal,
  currencyScale,
  type PriceableLine,
  priceLine,
  roundMoney,
  subtractDecimal,
  sumLines,
} from '@zylvexa/shared-utils';
import { AppException } from '../../common/errors/app.exception';

/** Largest amount that fits NUMERIC(19,4). */
const MAX_AMOUNT = '999999999999999';

export interface SaleLine extends PriceableLine {
  variantId: string;
}

export interface PaymentInput {
  method: PosPaymentMethod;
  amount: string;
  reference?: string;
}

/** Normalizes an amount, rejecting fractions the currency does not have (e.g. 0.001 BDT). */
export function assertMoney(value: string, currency: string): string {
  const rounded = roundMoney(value, currency);
  if (compareDecimal(rounded, value) !== 0) {
    throw AppException.badRequest(`Amount has too many decimals for ${currency}`, [{ value }]);
  }
  return rounded;
}

/**
 * Prices a sale with the shared formula and rejects amounts that cannot be sold or stored.
 */
export function priceSale<T extends SaleLine>(items: T[], currency: string) {
  const lines = items.map(({ discount, ...line }) => {
    const discountTotal = assertMoney(discount, currency);
    const amounts = priceLine({ ...line, discount: discountTotal }, currency);
    if (compareDecimal(discountTotal, amounts.subtotal) > 0) {
      throw AppException.badRequest('Discount is larger than the line amount', [
        { variantId: line.variantId, subtotal: amounts.subtotal, discount },
      ]);
    }
    return { ...line, ...amounts };
  });
  const totals = sumLines(lines, currency);
  if (compareDecimal(addDecimal(totals.subtotal, totals.taxTotal), MAX_AMOUNT) > 0) {
    throw AppException.badRequest('The total amount is too large');
  }
  return { lines, totals };
}

/**
 * Splits payments over the total. Card and mobile payments are exact; only cash may exceed what
 * is due, and the excess is the customer's change. The returned amounts always add up to `total`.
 */
export function settlePayments(total: string, payments: PaymentInput[], currency: string) {
  const scale = currencyScale(currency);
  let due = roundMoney(total, currency);
  let changeDue = roundMoney('0', currency);
  if (payments.filter((p) => p.method === 'CASH').length > 1) {
    throw AppException.badRequest('A sale can have only one cash payment');
  }
  // Cash goes last, because it covers whatever the exact payments leave open.
  const ordered = [...payments].sort(
    (a, b) => Number(a.method === 'CASH') - Number(b.method === 'CASH'),
  );
  const settled = ordered.map((p) => {
    const tendered = assertMoney(p.amount, currency);
    if (compareDecimal(tendered, '0') === 0) {
      throw AppException.badRequest('Payment amounts must be greater than zero');
    }
    let amount = tendered;
    if (compareDecimal(tendered, due) > 0) {
      if (p.method !== 'CASH' || compareDecimal(due, '0') === 0) {
        throw AppException.badRequest('Payments exceed the total', [{ total }]);
      }
      amount = due;
      changeDue = subtractDecimal(tendered, due, scale);
    }
    due = subtractDecimal(due, amount, scale);
    return { method: p.method, amount, tendered, reference: p.reference || null };
  });
  if (compareDecimal(due, '0') > 0) {
    throw AppException.badRequest('Payments do not cover the total', [{ total, remaining: due }]);
  }
  return { payments: settled, changeDue };
}
