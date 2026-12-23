import { percentOfDecimal } from '@zylvexa/shared-utils';
import { lineAmounts, priceLines } from './purchase-amounts';

describe('purchase amounts', () => {
  it('computes percentages exactly and rounds half away from zero', () => {
    expect(percentOfDecimal('100', '15', 2)).toBe('15.00');
    expect(percentOfDecimal('0.10', '5', 2)).toBe('0.01'); // 0.005
    expect(percentOfDecimal('999999999999999.99', '7.5', 2)).toBe('75000000000000.00');
  });

  it('rounds each line to the currency precision', () => {
    expect(lineAmounts({ unitCost: '10.3333', quantity: 3, taxRate: '15' }, 'BDT')).toEqual({
      subtotal: '31.00',
      taxTotal: '4.65',
    });
    expect(lineAmounts({ unitCost: '10.5', quantity: 1, taxRate: '10' }, 'JPY')).toEqual({
      subtotal: '11',
      taxTotal: '1',
    });
  });

  it('document totals are the exact sum of the rounded lines', () => {
    const { totals } = priceLines(
      [
        { unitCost: '0.1', quantity: 1, taxRate: '0' },
        { unitCost: '0.2', quantity: 1, taxRate: '0' },
        { unitCost: '100', quantity: 2, taxRate: '7.5' },
      ],
      'BDT',
    );
    expect(totals).toEqual({ subtotal: '200.30', taxTotal: '15.00', total: '215.30' });
  });

  it('rejects totals that do not fit the database column', () => {
    expect(() =>
      priceLines([{ unitCost: '999999999999999', quantity: 1000, taxRate: '0' }], 'BDT'),
    ).toThrow('The total amount is too large');
  });
});
