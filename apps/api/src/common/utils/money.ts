import { compareDecimal, roundMoney } from '@zylvexa/shared-utils';
import { AppException } from '../errors/app.exception';

/** Largest amount that fits NUMERIC(19,4). */
export const MAX_AMOUNT = '999999999999999';

/** Normalizes an amount, rejecting fractions the currency does not have (e.g. 0.001 BDT). */
export function assertMoney(value: string, currency: string): string {
  const rounded = roundMoney(value, currency);
  if (compareDecimal(rounded, value) !== 0) {
    throw AppException.badRequest(`Amount has too many decimals for ${currency}`, [{ value }]);
  }
  return rounded;
}
