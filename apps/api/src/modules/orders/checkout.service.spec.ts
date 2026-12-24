import { AppException } from '../../common/errors/app.exception';
import { type CartLine } from '../cart/cart.service';
import { CheckoutService } from './checkout.service';
import { type CheckoutDto } from './dto/order.dto';

const customer = { tenantId: 't1', currency: 'BDT', customerId: 'c1', sessionId: 's1' };

const line = (over: Partial<CartLine> = {}): CartLine => ({
  variantId: 'v1',
  sku: 'SKU-1',
  productName: 'Rice',
  productSlug: 'rice',
  variantName: '5 kg',
  imageUrl: null,
  quantity: 2,
  unitPrice: '100',
  unitCost: '60',
  taxRate: '15',
  trackInventory: true,
  issue: null,
  subtotal: '200.00',
  discountTotal: '0.00',
  taxTotal: '30.00',
  ...over,
});

const dto = (expectedTotal: string): CheckoutDto => ({
  expectedTotal,
  paymentMethod: 'CASH_ON_DELIVERY',
  shippingAddress: {
    recipientName: 'Rahim',
    phone: '01712345678',
    line1: 'House 1',
    city: 'Dhaka',
    countryCode: 'BD',
  },
});

function setup(lines: CartLine[], holdError?: Error) {
  // Thrown by the order insert, to stop right after everything these tests look at.
  const reached = new Error('order insert reached');
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ value: 7 }]),
    order: { create: jest.fn().mockRejectedValue(reached) },
  };
  const hold = holdError ? jest.fn().mockRejectedValue(holdError) : jest.fn();
  const service = new CheckoutService(
    { transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as never,
    {
      requireOpen: () => ({ warehouseId: 'w1', deliveryFee: { toFixed: () => '60' }, zones: [] }),
    } as never,
    { lockLines: () => lines } as never,
    { hold } as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, tx, hold, reached };
}

describe('CheckoutService', () => {
  it('stores the prices and totals calculated on the server', async () => {
    const { service, tx, reached } = setup([line()]);
    await expect(service.place(customer, dto('290'))).rejects.toBe(reached);
    expect(tx.order.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        number: 'ORD-000007',
        warehouseId: 'w1',
        subtotal: '200.00',
        taxTotal: '30.00',
        deliveryFee: '60.00',
        total: '290.00',
        paymentStatus: 'UNPAID',
      }),
    });
  });

  it('refuses a total that no longer matches before touching stock', async () => {
    const { service, hold } = setup([line()]);
    await expect(service.place(customer, dto('230'))).rejects.toMatchObject({
      code: 'CONFLICT',
      details: [{ expectedTotal: '230', total: '290.00' }],
    });
    expect(hold).not.toHaveBeenCalled();
  });

  it('holds only stock-tracked lines, without an expiry', async () => {
    const { service, hold, reached } = setup([
      line(),
      line({ variantId: 'v2', trackInventory: false }),
    ]);
    await expect(service.place(customer, dto('520'))).rejects.toBe(reached);
    expect(hold.mock.calls[0].slice(2)).toEqual(['w1', [{ variantId: 'v1', quantity: 2 }]]);
  });

  it('refuses empty carts and products that are no longer sold', async () => {
    await expect(setup([]).service.place(customer, dto('0'))).rejects.toThrow('cart is empty');
    await expect(
      setup([line({ issue: 'UNAVAILABLE' })]).service.place(customer, dto('290')),
    ).rejects.toMatchObject({ code: 'CONFLICT', details: [{ variantId: 'v1' }] });
  });

  it('never tells the customer how much stock is left', async () => {
    const ledgerError = new AppException('INSUFFICIENT_STOCK', 'Not enough stock available', 409, [
      { warehouseId: 'w1', variantId: 'v1', available: 1, requested: 2 },
    ]);
    await expect(
      setup([line()], ledgerError).service.place(customer, dto('290')),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK', details: [{ variantId: 'v1' }] });
  });
});
