import {
  addDecimal,
  compareDecimal,
  formatMoney,
  multiplyDecimal,
  roundMoney,
  slugify,
  subtractDecimal,
} from '@zylvexa/shared-utils';

describe('decimal money helpers (no floating point)', () => {
  it('adds exactly where floats fail', () => {
    expect(addDecimal('0.1', '0.2', 2)).toBe('0.30');
    expect(subtractDecimal('10.00', '0.01', 2)).toBe('9.99');
  });

  it('multiplies by integer quantities', () => {
    expect(multiplyDecimal('19.99', 3, 2)).toBe('59.97');
    expect(() => multiplyDecimal('1', 1.5)).toThrow();
  });

  it('rounds to the currency precision', () => {
    expect(roundMoney('10.005', 'BDT')).toBe('10.01');
    expect(roundMoney('10.5', 'JPY')).toBe('11');
    expect(roundMoney('1.2345', 'KWD')).toBe('1.235');
  });

  it('compares and formats', () => {
    expect(compareDecimal('2.50', '2.5')).toBe(0);
    expect(compareDecimal('-1', '0')).toBe(-1);
    expect(formatMoney('1234567.5', 'BDT')).toBe('1,234,567.50 BDT');
  });

  it('slugifies', () => {
    expect(slugify('  Blue T-Shirt (Medium) ')).toBe('blue-t-shirt-medium');
  });
});
