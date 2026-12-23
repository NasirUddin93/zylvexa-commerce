import { Prisma } from '@prisma/client';
import { EmailProcessor } from './email.processor';

const order = {
  number: 'ORD-000001',
  currency: 'BDT',
  total: new Prisma.Decimal('1290.5'),
  items: [{ quantity: 2, productName: 'Rice <b>', variantName: '5 kg' }],
  customer: { email: 'rahim@example.com', tenant: { name: 'Shop Alpha' } },
};

describe('EmailProcessor: orders', () => {
  const findFirst = jest.fn();
  const send = jest.fn();
  const record = jest.fn();
  const processor = new EmailProcessor(
    { order: { findFirst } } as never,
    { send } as never,
    {} as never,
    {} as never,
    { alreadySent: async () => false, record } as never,
    { get: () => 'http://localhost' } as never,
    {} as never,
  );
  const run = (type: string, payload: object, tenantId: string | null = 't1') =>
    processor.process({ data: { eventId: 'e1', type, tenantId, payload } } as never);

  beforeEach(() => {
    jest.clearAllMocks();
    findFirst.mockResolvedValue(order);
  });

  it('confirms a placed order with its lines and total', async () => {
    await expect(run('order.placed', { orderId: 'o1' })).resolves.toBe('sent');
    expect(findFirst.mock.calls[0][0].where).toEqual({ id: 'o1', tenantId: 't1' });
    const mail = send.mock.calls[0][0];
    expect(mail).toMatchObject({
      to: 'rahim@example.com',
      subject: 'Shop Alpha: order ORD-000001 received',
    });
    expect(mail.text).toContain('1,290.50 BDT');
    expect(mail.html).toContain('<li>2 × Rice &lt;b&gt; (5 kg)</li>');
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ template: 'order-placed' }));
  });

  it('reports the status of the event and skips internal steps', async () => {
    await expect(run('order.status_changed', { orderId: 'o1', status: 'SHIPPED' })).resolves.toBe(
      'sent',
    );
    expect(send.mock.calls[0][0].subject).toBe('Shop Alpha: order ORD-000001 on its way');
    await expect(
      run('order.status_changed', { orderId: 'o1', status: 'PROCESSING' }),
    ).resolves.toBe('skipped');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('never reads an order without a tenant', async () => {
    await expect(run('order.placed', { orderId: 'o1' }, null)).resolves.toBe('skipped');
    expect(findFirst).not.toHaveBeenCalled();
  });
});
