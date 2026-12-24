/**
 * Exact decimal arithmetic on decimal strings using BigInt.
 * Never use JavaScript floating point numbers for money.
 */
const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

/** Number of fraction digits per ISO 4217 currency; defaults to 2. */
const CURRENCY_SCALE: Record<string, number> = {
  BDT: 2,
  USD: 2,
  EUR: 2,
  JPY: 0,
  KWD: 3,
  BHD: 3,
};

export function currencyScale(currency: string): number {
  return CURRENCY_SCALE[currency.toUpperCase()] ?? 2;
}

export function isDecimalString(value: string): boolean {
  return DECIMAL_RE.test(value);
}

function toScaled(value: string, scale: number): bigint {
  if (!isDecimalString(value)) throw new Error(`Invalid decimal: ${value}`);
  const negative = value.startsWith('-');
  const [intPart, fracPart = ''] = (negative ? value.slice(1) : value).split('.');
  const frac = fracPart.padEnd(scale + 1, '0');
  let scaled = BigInt(intPart + frac.slice(0, scale));
  // Round half away from zero using the next digit.
  if (Number(frac[scale] ?? '0') >= 5) scaled += 1n;
  return negative ? -scaled : scaled;
}

function fromScaled(value: bigint, scale: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(scale + 1, '0');
  const intPart = digits.slice(0, digits.length - scale);
  const fracPart = scale > 0 ? '.' + digits.slice(digits.length - scale) : '';
  return (negative && value !== 0n ? '-' : '') + intPart + fracPart;
}

const WORK_SCALE = 6;

export function addDecimal(a: string, b: string, scale = WORK_SCALE): string {
  return fromScaled(toScaled(a, scale) + toScaled(b, scale), scale);
}

export function subtractDecimal(a: string, b: string, scale = WORK_SCALE): string {
  return fromScaled(toScaled(a, scale) - toScaled(b, scale), scale);
}

/** Multiplies a decimal by an integer quantity. */
export function multiplyDecimal(a: string, quantity: number, scale = WORK_SCALE): string {
  if (!Number.isInteger(quantity)) throw new Error('Quantity must be an integer');
  return fromScaled(toScaled(a, scale) * BigInt(quantity), scale);
}

/** `rate` percent of `amount` (e.g. 15% tax), rounded half away from zero to `scale` digits. */
export function percentOfDecimal(amount: string, rate: string, scale = WORK_SCALE): string {
  // Scales add up (6 + 6), plus 2 digits for the division by 100, so the product is exact.
  const product = toScaled(amount, WORK_SCALE) * toScaled(rate, WORK_SCALE);
  return fromScaled(toScaled(fromScaled(product, WORK_SCALE * 2 + 2), scale), scale);
}

/** `part` of `whole` equal shares of an amount that is not negative, rounded half up. */
export function shareOfDecimal(
  amount: string,
  part: number,
  whole: number,
  scale = WORK_SCALE,
): string {
  if (whole <= 0 || part < 0 || amount.startsWith('-')) throw new Error('Invalid share');
  const divisor = BigInt(whole);
  const product = toScaled(amount, scale) * BigInt(part);
  return fromScaled((2n * product + divisor) / (2n * divisor), scale);
}

export function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const x = toScaled(a, WORK_SCALE);
  const y = toScaled(b, WORK_SCALE);
  return x === y ? 0 : x < y ? -1 : 1;
}

/** Rounds a decimal string to the currency's minor-unit precision. */
export function roundMoney(value: string, currency: string): string {
  return fromScaled(toScaled(value, currencyScale(currency)), currencyScale(currency));
}

/** Formats a decimal string for display (e.g. "1,250.50 BDT"). */
export function formatMoney(value: string, currency: string): string {
  const rounded = roundMoney(value, currency);
  const negative = rounded.startsWith('-');
  const [intPart, fracPart] = (negative ? rounded.slice(1) : rounded).split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${grouped}${fracPart ? '.' + fracPart : ''} ${currency.toUpperCase()}`;
}
