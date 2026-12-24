import { returnedAmounts, shareOfDecimal } from '@zylvexa/shared-utils';
import { assertMoney } from '../../common/utils/money';
import { priceSale, settlePayments } from './sale-amounts';

const line = (over: object = {}) => ({
  variantId: 'v1',
  quantity: 1,
  unitPrice: '100',
  taxRate: '0',
  discount: '0',
  ...over,
});

describe('priceSale', () => {
  it('charges tax on the discounted amount', () => {
    const { lines, totals } = priceSale(
      [line({ quantity: 3, unitPrice: '99.99', taxRate: '15', discount: '29.97' }), line()],
      'BDT',
    );
    expect(lines[0]).toMatchObject({
      subtotal: '299.97',
      discountTotal: '29.97',
      taxTotal: '40.50',
    });
    expect(totals).toEqual({
      subtotal: '399.97',
      discountTotal: '29.97',
      taxTotal: '40.50',
      total: '410.50',
    });
  });

  it('uses the currency precision', () => {
    const { totals } = priceSale([line({ unitPrice: '10.5', quantity: 1 })], 'JPY');
    expect(totals.total).toBe('11');
  });

  it('rejects discounts above the line amount and oversized totals', () => {
    expect(() => priceSale([line({ discount: '100.01' })], 'BDT')).toThrow('Discount is larger');
    expect(() => priceSale([line({ unitPrice: '999999999999999', quantity: 2 })], 'BDT')).toThrow(
      'too large',
    );
  });
});

describe('settlePayments', () => {
  it('gives change from cash only', () => {
    expect(settlePayments('85.50', [{ method: 'CASH', amount: '100' }], 'BDT')).toEqual({
      payments: [{ method: 'CASH', amount: '85.50', tendered: '100.00', reference: null }],
      changeDue: '14.50',
    });
    expect(() => settlePayments('85.50', [{ method: 'CARD', amount: '100' }], 'BDT')).toThrow(
      'exceed',
    );
  });

  it('applies cash after exact payments, whatever the order', () => {
    const { payments, changeDue } = settlePayments(
      '100',
      [
        { method: 'CASH', amount: '50' },
        { method: 'MOBILE', amount: '60', reference: 'TX1' },
      ],
      'BDT',
    );
    expect(payments).toEqual([
      { method: 'MOBILE', amount: '60.00', tendered: '60.00', reference: 'TX1' },
      { method: 'CASH', amount: '40.00', tendered: '50.00', reference: null },
    ]);
    expect(changeDue).toBe('10.00');
  });

  it('rejects missing, zero, needless and repeated cash payments', () => {
    const cash = (amount: string) => ({ method: 'CASH' as const, amount });
    expect(() => settlePayments('10', [], 'BDT')).toThrow('do not cover');
    expect(() => settlePayments('10', [cash('9.99')], 'BDT')).toThrow('do not cover');
    expect(() => settlePayments('10', [cash('0')], 'BDT')).toThrow('greater than zero');
    expect(() => settlePayments('10', [cash('5'), cash('5')], 'BDT')).toThrow('only one cash');
    expect(() =>
      settlePayments('10', [{ method: 'CARD', amount: '10' }, cash('5')], 'BDT'),
    ).toThrow('exceed');
  });

  it('needs no payment for a free sale', () => {
    expect(settlePayments('0', [], 'BDT')).toEqual({ payments: [], changeDue: '0.00' });
  });
});

describe('assertMoney', () => {
  it('rejects precision the currency does not have', () => {
    expect(assertMoney('10.5000', 'BDT')).toBe('10.50');
    expect(() => assertMoney('10.001', 'BDT')).toThrow('too many decimals');
    expect(() => assertMoney('10.5', 'JPY')).toThrow('too many decimals');
  });
});

describe('returnedAmounts', () => {
  const back = (over: object, returned: number, quantity: number, currency = 'BDT') =>
    returnedAmounts(
      { quantity: 3, subtotal: '300', discountTotal: '10', taxTotal: '43.5', ...over },
      returned,
      quantity,
      currency,
    );

  it('gives back the whole line, however it is split', () => {
    expect(back({}, 0, 3)).toEqual({ netTotal: '290.00', taxTotal: '43.50', total: '333.50' });
    const parts = [back({}, 0, 1), back({}, 1, 1), back({}, 2, 1)];
    expect(parts.map((p) => p.total)).toEqual(['111.17', '111.16', '111.17']);
    expect(back({}, 1, 2).total).toBe('222.33');
  });

  it('gives nothing back for goods that were free, and uses the precision of the currency', () => {
    expect(back({ discountTotal: '300', taxTotal: '0' }, 0, 2).total).toBe('0.00');
    expect(back({ subtotal: '100', discountTotal: '0', taxTotal: '0' }, 0, 1, 'JPY').total).toBe(
      '33',
    );
  });

  it('refuses shares that make no sense', () => {
    expect(() => shareOfDecimal('10', 1, 0)).toThrow();
    expect(() => shareOfDecimal('-10', 1, 2)).toThrow();
  });
});
