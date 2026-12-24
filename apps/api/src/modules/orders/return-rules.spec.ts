import { Prisma } from '@prisma/client';
import { deliveryFeeFor } from '@zylvexa/shared-utils';
import { canCustomerReturn, returnableItems, returnValue } from './return-rules';

const DAY = 24 * 60 * 60_000;
const line = (quantity: number, restockedQuantity = 0, discardedQuantity = 0) => ({
  orderItemId: 'i1',
  quantity,
  restockedQuantity,
  discardedQuantity,
});

describe('returns', () => {
  it('counts open returns in full and received ones by what arrived', () => {
    const items = [{ id: 'i1', quantity: 5 }];
    const left = (returns: Parameters<typeof returnableItems>[1]) =>
      returnableItems(items, returns)[0]?.quantity ?? 0;
    expect(left([])).toBe(5);
    expect(left([{ status: 'REQUESTED', items: [line(2)] }])).toBe(3);
    expect(left([{ status: 'RECEIVED', items: [line(4, 1, 1)] }])).toBe(3);
    expect(left([{ status: 'REJECTED', items: [line(5)] }])).toBe(5);
    expect(left([{ status: 'APPROVED', items: [line(5)] }])).toBe(0);
  });

  it('gives a share of the discounted price with tax', () => {
    const d = (value: string) => new Prisma.Decimal(value);
    const item = { quantity: 3, subtotal: d('300'), discountTotal: d('30'), taxTotal: d('27') };
    expect(returnValue([{ quantity: 2, item }]).toFixed(2)).toBe('198.00');
  });

  it('closes for customers after the days of the store', () => {
    const at = new Date('2026-01-01T00:00:00Z');
    const order = {
      status: 'DELIVERED' as const,
      history: [{ toStatus: 'DELIVERED' as const, createdAt: at }],
    };
    expect(canCustomerReturn(order, 7, at.getTime() + 7 * DAY - 1)).toBe(true);
    expect(canCustomerReturn(order, 7, at.getTime() + 7 * DAY)).toBe(false);
    expect(canCustomerReturn(order, 0, at.getTime())).toBe(false);
  });
});

describe('deliveryFeeFor', () => {
  const store = {
    deliveryFee: '120',
    deliveryZones: [
      { fee: '60', areas: ['Dhaka'] },
      { fee: '90', areas: ["Cox's Bazar", 'Gazipur'] },
    ],
  };
  it.each([
    ['dhaka ', null, '60'],
    ['Savar', 'DHAKA', '60'],
    // The city is more exact than the district.
    ['Gazipur', 'Dhaka', '90'],
    ["cox's  bazar", undefined, '90'],
    ['Sylhet', '', '120'],
  ])('%s, %s costs %s', (city, region, fee) => {
    expect(deliveryFeeFor(store, { city, region })).toBe(fee);
  });
});
