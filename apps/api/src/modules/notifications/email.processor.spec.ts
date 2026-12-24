import { Prisma } from '@prisma/client';
import { EmailProcessor } from './email.processor';

const order = {
  id: 'o1',
  number: 'ORD-000001',
  currency: 'BDT',
  total: new Prisma.Decimal('1290.5'),
  items: [{ quantity: 2, productName: 'Rice <b>', variantName: '5 kg' }],
  customer: { email: 'rahim@example.com', tenant: { name: 'Shop Alpha' } },
};

describe('EmailProcessor', () => {
  const findFirst = jest.fn();
  const findShipment = jest.fn();
  const findReturn = jest.fn();
  const findCustomer = jest.fn();
  const findSubscription = jest.fn();
  const issue = jest.fn();
  const send = jest.fn();
  const record = jest.fn();
  const processor = new EmailProcessor(
    {
      order: { findFirst },
      shipment: { findFirst: findShipment },
      orderReturn: { findFirst: findReturn },
      customer: { findFirst: findCustomer },
      user: { findUnique: async () => ({ email: 'owner@example.com', status: 'ACTIVE' }) },
      tenantSubscription: { findUnique: findSubscription },
      subscriptionInvoice: {
        findFirst: async () => ({
          number: 7,
          planName: 'Growth',
          total: new Prisma.Decimal('2490'),
          currency: 'BDT',
        }),
      },
    } as never,
    { send } as never,
    {} as never,
    { issue } as never,
    {} as never,
    { alreadySent: async () => false, isFlooded: async () => false, record } as never,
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

  it('tells how to follow the parcel', async () => {
    findShipment.mockResolvedValue({
      courierName: 'Steadfast',
      trackingNumber: 'T-1',
      trackingUrl: 'https://courier.test/T-1',
    });
    await run('order.status_changed', { orderId: 'o1', status: 'SHIPPED' });
    const { text, html } = send.mock.calls[0][0];
    expect(text).toContain('It is delivered by Steadfast, tracking number T-1.');
    expect(html).toContain('href="https://courier.test/T-1"');
  });

  it('sends the answer to a return with the message of the store', async () => {
    findReturn.mockResolvedValue({ status: 'REJECTED', reply: 'It was <used>' });
    await run('order.return_decided', { orderId: 'o1', returnId: 'r1' });
    expect(findReturn.mock.calls[0][0].where).toEqual({ id: 'r1', tenantId: 't1', orderId: 'o1' });
    const { text, html } = send.mock.calls[0][0];
    expect(text).toContain('cannot accept your return for order ORD-000001');
    expect(html).toContain('It was &lt;used&gt;');
  });

  it("links a new password to the customer's own store", async () => {
    findCustomer.mockResolvedValue({
      id: 'c1',
      email: 'rahim@example.com',
      name: 'Rahim',
      tenant: { name: 'Shop Alpha' },
    });
    issue.mockResolvedValue('secret');
    const payload = { customerId: 'c1', storeHost: 'alpha.localhost:3200' };
    await expect(run('customer.password_reset_requested', payload)).resolves.toBe('sent');
    expect(findCustomer.mock.calls[0][0].where).toEqual({
      id: 'c1',
      tenantId: 't1',
      status: 'ACTIVE',
    });
    expect(issue).toHaveBeenCalledWith('t1', 'c1');
    expect(send.mock.calls[0][0].text).toContain(
      'http://alpha.localhost:3200/reset-password?token=secret',
    );
  });

  it('never reads an order without a tenant', async () => {
    await expect(run('order.placed', { orderId: 'o1' }, null)).resolves.toBe('skipped');
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('warns owners about their subscription, unless it was paid in the meantime', async () => {
    findSubscription.mockResolvedValue({
      isTrial: false,
      cancelAtPeriodEnd: false,
      // 1 June in Dhaka.
      periodEnd: new Date('2026-05-31T20:00:00Z'),
      lastNotice: 'PAST_DUE',
      tenant: { name: 'Shop <A>', timezone: 'Asia/Dhaka' },
    });
    const notice = (kind: string) => run('subscription.notice', { userId: 'u1', notice: kind });
    await expect(notice('ENDING')).resolves.toBe('skipped');
    await expect(notice('PAST_DUE')).resolves.toBe('sent');
    const mail = send.mock.calls[0][0];
    expect(mail.to).toBe('owner@example.com');
    expect(mail.text).toContain('ended on 1 June 2026. Everything still works until 8 June 2026');
    expect(mail.text).toContain('Pay invoice SUB-000007 of 2,490.00 BDT for the Growth plan');
    expect(mail.html).toContain('Shop &lt;A&gt;');
  });
});
