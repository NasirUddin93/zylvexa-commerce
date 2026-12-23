import { priceLine } from '@zylvexa/shared-utils';
import { orderTotals } from './order-totals';

const line = (unitPrice: string, quantity: number, taxRate = '0', currency = 'BDT') =>
  priceLine({ unitPrice, quantity, taxRate, discount: '0' }, currency);

describe('orderTotals', () => {
  it('adds an untaxed delivery fee to the taxed goods', () => {
    expect(orderTotals([line('100', 2, '15'), line('50.50', 1)], '60', 'BDT')).toEqual({
      subtotal: '250.50',
      discountTotal: '0.00',
      taxTotal: '30.00',
      deliveryFee: '60.00',
      total: '340.50',
    });
  });

  it('stays exact where floating point would not', () => {
    const lines = [line('0.10', 1), line('0.20', 1)];
    expect(orderTotals(lines, '0.70', 'BDT').total).toBe('1.00');
  });

  it('uses the precision of the currency', () => {
    expect(orderTotals([line('99.5', 1, '10', 'JPY')], '10', 'JPY')).toMatchObject({
      subtotal: '100',
      taxTotal: '10',
      total: '120',
    });
  });

  it('charges no delivery for an empty cart', () => {
    expect(orderTotals([], '60', 'BDT')).toMatchObject({ deliveryFee: '0.00', total: '0.00' });
  });
});
