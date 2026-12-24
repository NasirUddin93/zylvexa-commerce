import { PaymentReconcilerService } from '../src/modules/payments/payment-reconciler.service';
import { FAKE_STORE, FakeSslcommerz } from './fake-sslcommerz';
import {
  adjust,
  auth,
  createProduct,
  createTenant,
  createTestApp,
  hire,
  key,
  PASSWORD,
  register,
  type Session,
  type TestContext,
  uniqueEmail,
} from './utils';

interface Shopper {
  host: string;
  token: string;
}

const ADDRESS = {
  recipientName: 'Rahim Uddin',
  phone: '01712-345678',
  line1: 'House 12, Road 5',
  city: 'Dhaka',
  countryCode: 'BD',
};
const ACCOUNT = {
  isEnabled: true,
  isLive: false,
  merchantId: FAKE_STORE.id,
  secret: FAKE_STORE.password,
};
const MINUTE = 60_000;

/** Phase 6 acceptance: duplicate callbacks do not duplicate payments, refunds or stock movements. */
describe('Online payments (e2e)', () => {
  const gateway = new FakeSslcommerz();
  let t: TestContext;
  let owner: Session;
  let ownerB: Session;
  let a: Awaited<ReturnType<typeof createTenant>>;
  let b: Awaited<ReturnType<typeof createTenant>>;
  let shopper: Shopper;
  let variantId: string;

  type Method = 'get' | 'post' | 'put';

  const shop = (method: Method, path: string, as: Shopper, body?: object) =>
    t
      .http()
      [method](`/api/v1/storefront${path}`)
      .set('x-storefront-host', as.host)
      .set('authorization', `Bearer ${as.token}`)
      .set('idempotency-key', key())
      .send(body);
  const staff = (method: Method, path: string, body?: object, as = owner, tenant = a) =>
    t
      .http()
      [method](`/api/v1${path}`)
      .set(auth(as, tenant.tenantId))
      .set('idempotency-key', key())
      .send(body);
  const callback = (message: object) =>
    t.http().post('/api/v1/webhooks/payments/sslcommerz').type('form').send(message);

  async function signUp(slug = a.slug): Promise<Shopper> {
    const host = `${slug}.zylvexa.test`;
    const res = await t
      .http()
      .post('/api/v1/storefront/auth/register')
      .set('x-storefront-host', host)
      .send({ email: uniqueEmail('payer'), password: PASSWORD, name: 'Rahim Uddin' })
      .expect(201);
    return { host, token: res.body.data.token };
  }

  const checkout = (expectedTotal: string, paymentMethod = 'ONLINE', as = shopper) =>
    shop('post', '/checkout', as, { expectedTotal, paymentMethod, shippingAddress: ADDRESS });

  /** Orders one product of 100 BDT; delivery costs 60. */
  async function order(paymentMethod = 'ONLINE'): Promise<string> {
    await shop('put', `/cart/items/${variantId}`, shopper, { quantity: 1 }).expect(200);
    return (await checkout('160', paymentMethod).expect(201)).body.data.id;
  }

  /** Opens the payment page and returns our reference of the attempt. */
  async function open(id: string): Promise<string> {
    const res = await shop('post', `/orders/${id}/pay`, shopper).expect(200);
    return new URL(res.body.data.redirectUrl).searchParams.get('ref')!;
  }

  /** An order that was paid and confirmed. */
  async function paidOrder(): Promise<{ id: string; paymentId: string }> {
    const id = await order();
    const reference = await open(id);
    gateway.pay(reference);
    await callback(gateway.callback(reference)).expect(200);
    return { id, paymentId: (await view(id)).payments[0].id };
  }

  const view = async (id: string) => (await staff('get', `/orders/${id}`).expect(200)).body.data;
  const reconcile = () => t.app.get(PaymentReconcilerService).run();
  const stock = async () => {
    const { onHand, reserved } = await t.prisma.inventoryBalance.findFirstOrThrow({
      where: { tenantId: a.tenantId, variantId },
    });
    return { onHand, reserved };
  };
  /** Pretends that the order was placed longer ago. */
  const overdue = (id: string, minutes: number) =>
    t.prisma.order.update({
      where: { id },
      data: { paymentDueAt: new Date(Date.now() - minutes * MINUTE) },
    });
  const refund = (id: string, body: object, as = owner) =>
    staff('post', `/orders/${id}/refunds`, { channel: 'PROVIDER', reason: 'Damaged', ...body }, as);

  beforeAll(async () => {
    await gateway.listen(Number(new URL(process.env.SSLCOMMERZ_SANDBOX_URL!).port));
    t = await createTestApp();
    owner = await register(t, 'pay-owner');
    ownerB = await register(t, 'pay-owner-b');
    a = await createTenant(t, owner, 'Pay Shop A');
    b = await createTenant(t, ownerB, 'Pay Shop B');
    const store = { acceptsOrders: true, deliveryFee: '60' };
    await staff('put', '/online-store', { ...store, warehouseId: a.warehouseId }).expect(200);
    await staff('put', '/online-store', { ...store, warehouseId: b.warehouseId }, ownerB, b).expect(
      200,
    );
    ({ variantId } = await createProduct(t, owner, a.tenantId, 'PAY-1'));
    await adjust(t, owner, a.tenantId, a.warehouseId, variantId, 1000).expect(201);
    shopper = await signUp();
  });
  beforeEach(() => {
    gateway.down = false;
    gateway.refundMode = 'processing';
  });
  afterAll(async () => {
    await t.app.close();
    await gateway.close();
  });

  describe('merchant account', () => {
    it('is refused at checkout until the business sets it up', async () => {
      await shop('put', `/cart/items/${variantId}`, shopper, { quantity: 1 }).expect(200);
      const refused = await checkout('160').expect(409);
      expect(refused.body.error.code).toBe('PAYMENT_UNAVAILABLE');
    });

    it('is saved only when the provider accepts it', async () => {
      const wrong = await staff('put', '/payment-account', { ...ACCOUNT, secret: 'wrong' });
      expect(wrong.status).toBe(400);
      expect(wrong.body.message).toContain('does not accept this store ID and password');
      gateway.down = true;
      const unknown = await staff('put', '/payment-account', ACCOUNT);
      gateway.down = false;
      expect(unknown.status).toBe(409);
      expect(unknown.body.message).toContain('Nothing was saved');
      expect((await staff('get', '/payment-account').expect(200)).body.data.hasSecret).toBe(false);

      // An account that is not used yet may be wrong, until somebody turns it on.
      const off = { ...ACCOUNT, secret: 'wrong', isEnabled: false };
      await staff('put', '/payment-account', off).expect(200);
      await staff('put', '/payment-account', { ...ACCOUNT, secret: undefined }).expect(400);
    });

    it('never gives the password back', async () => {
      const saved = await staff('put', '/payment-account', ACCOUNT).expect(200);
      const read = await staff('get', '/payment-account').expect(200);
      expect(read.body.data).toEqual({
        provider: 'SSLCOMMERZ',
        isEnabled: true,
        isLive: false,
        merchantId: FAKE_STORE.id,
        hasSecret: true,
        unavailable: null,
      });
      const row = await t.prisma.paymentAccount.findFirstOrThrow();
      const logs = await t.prisma.auditLog.findMany({ where: { tenantId: a.tenantId } });
      for (const text of [saved.text, read.text, JSON.stringify([row, logs])]) {
        expect(text).not.toContain(FAKE_STORE.password);
      }
      // Changing the switch keeps the password; another account needs its own.
      await staff('put', '/payment-account', { ...ACCOUNT, secret: undefined }).expect(200);
      const live = { ...ACCOUNT, isLive: true, secret: undefined };
      await staff('put', '/payment-account', live).expect(400);
    });

    it('is only for people who manage the business', async () => {
      const manager = await hire(t, owner, a.tenantId, 'Manager', [a.branchId]);
      await staff('get', '/payment-account', undefined, manager).expect(403);
      await staff('put', '/payment-account', ACCOUNT, manager).expect(403);
      const other = await staff('get', '/payment-account', undefined, ownerB, b).expect(200);
      expect(other.body.data).toMatchObject({ isEnabled: false, hasSecret: false });
    });
  });

  describe('paying', () => {
    it('confirms the order once the provider has the money', async () => {
      const id = await order();
      const placed = (await shop('get', `/orders/${id}`, shopper).expect(200)).body.data;
      expect(placed).toMatchObject({ status: 'PENDING', paymentStatus: 'UNPAID', canPay: true });

      const reference = await open(id);
      expect(gateway.sessions.get(reference)!.fields).toMatchObject({
        total_amount: '160.00',
        currency: 'BDT',
        success_url: `http://${shopper.host}/payment/return?order=${id}`,
        ipn_url: 'http://api.zylvexa.test/api/v1/webhooks/payments/sslcommerz',
      });
      // Coming back without paying proves nothing, and the same page can be used again.
      const back = await shop('post', `/orders/${id}/payment-check`, shopper).expect(200);
      expect(back.body.data).toMatchObject({ paymentStatus: 'UNPAID', canPay: true });
      expect(await open(id)).toBe(reference);

      gateway.pay(reference);
      await t.prisma.payment.updateMany({ where: { reference }, data: { checkedAt: null } });
      const paid = await shop('post', `/orders/${id}/payment-check`, shopper).expect(200);
      expect(paid.body.data).toMatchObject({
        status: 'CONFIRMED',
        paymentStatus: 'PAID',
        canPay: false,
        canCancel: false,
        payment: { status: 'SUCCEEDED', isTest: true },
      });
      const again = await shop('post', `/orders/${id}/pay`, shopper).expect(200);
      expect(again.body.data.redirectUrl).toBeNull();
    });

    it('counts a payment once, however often and in parallel it is reported', async () => {
      const before = await stock();
      const id = await order();
      const reference = await open(id);
      gateway.pay(reference);
      const message = gateway.callback(reference);
      const answers = await Promise.all([
        ...Array.from({ length: 10 }, () => callback(message)),
        ...Array.from({ length: 5 }, () => shop('post', `/orders/${id}/payment-check`, shopper)),
        reconcile(),
      ]);
      for (const res of answers) if ('status' in res) expect(res.status).toBe(200);
      await callback(message).expect(200);

      const found = await view(id);
      expect(found.payments).toHaveLength(1);
      expect(found.payments[0]).toMatchObject({ amount: '160', method: 'ONLINE', isTest: true });
      expect(found.history.map((h: { toStatus: string }) => h.toStatus)).toEqual([
        'PENDING',
        'CONFIRMED',
      ]);
      expect(found).toMatchObject({ refundDue: '0', attempts: [{ status: 'SUCCEEDED' }] });
      const events = await t.prisma.webhookEvent.findMany({ where: { payment: { reference } } });
      expect(events).toHaveLength(1);
      expect(JSON.stringify(events)).not.toMatch(/card_no|passwd|verify/);

      expect(await stock()).toEqual({ ...before, reserved: before.reserved + 1 });
      for (const status of ['PROCESSING', 'READY_TO_SHIP', 'SHIPPED']) {
        await staff('post', `/orders/${id}/status`, { status }).expect(200);
      }
      await callback(message).expect(200);
      expect(await stock()).toEqual({ onHand: before.onHand - 1, reserved: before.reserved });
    });

    it('refuses messages that are not signed for the account, without saying why', async () => {
      const id = await order();
      const reference = await open(id);
      gateway.pay(reference);
      const good = gateway.callback(reference);
      for (const bad of [
        { ...good, amount: '1.00' },
        { ...good, verify_sign: 'x' },
        gateway.callback(reference, 'other-password'),
        { ...good, tran_id: 'unknown' },
        {},
      ]) {
        const res = await callback(bad).expect(400);
        expect(res.body.message).toBe('Unknown message');
      }
      expect(await t.prisma.webhookEvent.count({ where: { payment: { reference } } })).toBe(0);
      expect((await view(id)).paymentStatus).toBe('UNPAID');
    });

    it('believes the provider, not a signed message', async () => {
      const id = await order();
      const reference = await open(id);
      gateway.pay(reference);
      const message = gateway.callback(reference);
      gateway.fail(reference);
      await callback(message).expect(200);
      expect(await view(id)).toMatchObject({ paymentStatus: 'UNPAID', status: 'PENDING' });
    });

    it('leaves another amount to staff', async () => {
      const id = await order();
      const reference = await open(id);
      gateway.pay(reference, { amount: '10.00' });
      await callback(gateway.callback(reference)).expect(200);
      const found = await view(id);
      expect(found).toMatchObject({
        paymentStatus: 'UNPAID',
        payments: [],
        attempts: [{ status: 'REVIEW' }],
      });
      await shop('post', `/orders/${id}/pay`, shopper).expect(409);
      await overdue(id, 60);
      await reconcile();
      expect((await view(id)).status).toBe('PENDING');
      await staff('post', `/orders/${id}/cancel`, {}).expect(200);
    });

    it('lets staff decide about a risky payment', async () => {
      const id = await order();
      const reference = await open(id);
      gateway.pay(reference, { risk: '1' });
      await callback(gateway.callback(reference)).expect(200);
      expect(await view(id)).toMatchObject({ status: 'PENDING', paymentStatus: 'PAID' });
      await shop('post', `/orders/${id}/cancel`, shopper).expect(409);
      await staff('post', `/orders/${id}/status`, { status: 'CONFIRMED' }).expect(200);
    });

    it('shows a second payment as money to give back', async () => {
      const id = await order();
      const first = await open(id);
      gateway.fail(first);
      await callback(gateway.callback(first)).expect(200);
      expect((await view(id)).attempts).toMatchObject([{ status: 'FAILED' }]);
      const second = await open(id);
      expect(second).not.toBe(first);
      gateway.pay(second);
      gateway.pay(first);
      await Promise.all([first, second].map((r) => callback(gateway.callback(r)).expect(200)));
      const found = await view(id);
      expect(found).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID', refundDue: '160' });
      expect(found.payments).toHaveLength(2);

      const [{ id: orderPaymentId }] = found.payments;
      await refund(id, { orderPaymentId, amount: '160', channel: 'MANUAL' }).expect(201);
      expect(await view(id)).toMatchObject({ paymentStatus: 'PAID', refundDue: '0' });
    });

    it('can be tried again after the provider was down', async () => {
      const id = await order();
      gateway.down = true;
      const refused = await shop('post', `/orders/${id}/pay`, shopper).expect(409);
      expect(refused.body.error.code).toBe('PAYMENT_UNAVAILABLE');
      expect(refused.text).not.toContain(FAKE_STORE.password);
      gateway.down = false;
      const reference = await open(id);
      gateway.pay(reference);
      gateway.down = true;
      await callback(gateway.callback(reference)).expect(503);
      expect((await view(id)).paymentStatus).toBe('UNPAID');
      gateway.down = false;
      await callback(gateway.callback(reference)).expect(200);
      expect((await view(id)).paymentStatus).toBe('PAID');
    });

    it('opens one payment page for a double click', async () => {
      const id = await order();
      const clicks = await Promise.all(
        [1, 2, 3].map(() => shop('post', `/orders/${id}/pay`, shopper)),
      );
      expect(clicks.map((c) => c.status).sort()[0]).toBe(200);
      expect((await view(id)).attempts).toHaveLength(1);
    });

    it('is possible only for the customer who ordered', async () => {
      const id = await order();
      const [stranger, foreigner] = [await signUp(), await signUp(b.slug)];
      for (const other of [stranger, foreigner]) {
        await shop('post', `/orders/${id}/payment-check`, other).expect(404);
      }
      await shop('post', `/orders/${id}/pay`, stranger).expect(404);
      // Store B takes no online payments at all.
      await shop('post', `/orders/${id}/pay`, foreigner).expect(409);
      await staff('post', `/orders/${id}/payment-check`, undefined, ownerB, b).expect(404);
      expect((await view(id)).attempts).toHaveLength(0);
    });
  });

  describe('unpaid orders', () => {
    it('are not prepared', async () => {
      const id = await order();
      await staff('post', `/orders/${id}/status`, { status: 'CONFIRMED' }).expect(409);
    });

    it('are cancelled when the time is over, and their stock is free again', async () => {
      const before = await stock();
      const id = await order();
      await open(id);
      await overdue(id, 5);
      await shop('post', `/orders/${id}/pay`, shopper).expect(409);
      await reconcile();
      expect((await view(id)).status).toBe('PENDING');

      await overdue(id, 16);
      await Promise.all([reconcile(), reconcile()]);
      const found = await view(id);
      expect(found).toMatchObject({ status: 'CANCELLED', attempts: [{ status: 'EXPIRED' }] });
      expect(found.history).toHaveLength(2);
      expect(found.history[1]).toMatchObject({ isAutomatic: true, note: 'Not paid in time' });
      expect(await stock()).toEqual(before);
    });

    it('are asked about one last time', async () => {
      const id = await order();
      const reference = await open(id);
      gateway.pay(reference);
      await overdue(id, 16);
      gateway.down = true;
      await reconcile();
      expect((await view(id)).status).toBe('PENDING');
      gateway.down = false;
      await reconcile();
      expect(await view(id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    });

    it('stay cancelled when the money comes too late, and the money is due back', async () => {
      const before = await stock();
      const id = await order();
      const reference = await open(id);
      await shop('post', `/orders/${id}/cancel`, shopper).expect(200);
      gateway.pay(reference);
      const message = gateway.callback(reference);
      await Promise.all([callback(message).expect(200), callback(message).expect(200)]);
      const found = await view(id);
      expect(found).toMatchObject({ status: 'CANCELLED', refundDue: '160' });
      expect(found.payments).toHaveLength(1);
      expect(await stock()).toEqual(before);
    });

    it('notices money that arrived without any message', async () => {
      const id = await order();
      const reference = await open(id);
      gateway.pay(reference);
      await reconcile();
      expect((await view(id)).paymentStatus).toBe('UNPAID');
      await t.prisma.payment.updateMany({
        where: { reference },
        data: { createdAt: new Date(Date.now() - 6 * MINUTE) },
      });
      await reconcile();
      expect((await view(id)).paymentStatus).toBe('PAID');
    });
  });

  describe('refunds', () => {
    const settleRefunds = async (id: string, status: string) => {
      const { reference } = (await view(id)).refunds.at(-1);
      gateway.refunds.get(reference)!.status = status;
      await t.prisma.refund.updateMany({ where: { orderId: id }, data: { checkedAt: null } });
      await Promise.all([reconcile(), reconcile()]);
    };

    it('counts when the provider has sent the money', async () => {
      const { id, paymentId: orderPaymentId } = await paidOrder();
      const res = await refund(id, { orderPaymentId, amount: '60' }).expect(201);
      expect(res.body.data).toMatchObject({
        paymentStatus: 'PAID',
        refundedTotal: '0',
        refunds: [{ status: 'PENDING', needsCheck: false }],
        payments: [{ refundable: '100' }],
      });
      await settleRefunds(id, 'refunded');
      expect(await view(id)).toMatchObject({
        paymentStatus: 'PARTIALLY_REFUNDED',
        refundedTotal: '60',
        refunds: [{ status: 'SUCCEEDED' }],
      });
      await refund(id, { orderPaymentId, amount: '100.01' }).expect(409);
      await refund(id, { orderPaymentId, amount: '0' }).expect(400);
      await refund(id, { orderPaymentId, amount: '100' }).expect(201);
      await settleRefunds(id, 'refunded');
      expect(await view(id)).toMatchObject({ paymentStatus: 'REFUNDED', refundedTotal: '160' });
      await staff('post', `/orders/${id}/status`, { status: 'PROCESSING' }).expect(409);
      expect(
        await t.prisma.outboxEvent.count({
          where: { type: 'order.refunded', payload: { path: ['orderId'], equals: id } },
        }),
      ).toBe(2);
    });

    it('never sends more than was paid, also for requests at the same time', async () => {
      const { id, paymentId: orderPaymentId } = await paidOrder();
      const sent = gateway.refunds.size;
      const results = await Promise.all(
        Array.from({ length: 5 }, () => refund(id, { orderPaymentId, amount: '160' })),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
      expect(gateway.refunds.size).toBe(sent + 1);
    });

    it('sends a repeated request once', async () => {
      const { id, paymentId: orderPaymentId } = await paidOrder();
      const sent = gateway.refunds.size;
      const idempotencyKey = key();
      const once = () =>
        refund(id, { orderPaymentId, amount: '10' }).set('idempotency-key', idempotencyKey);
      await once().expect(201);
      await once().expect(201);
      expect(gateway.refunds.size).toBe(sent + 1);
    });

    it('leaves a lost answer to staff instead of trying again', async () => {
      const { id, paymentId: orderPaymentId } = await paidOrder();
      gateway.refundMode = 'lost';
      const sent = gateway.refunds.size;
      const lost = await refund(id, { orderPaymentId, amount: '160' }).expect(201);
      const [{ id: refundId, status }] = lost.body.data.refunds;
      expect(status).toBe('PENDING');
      const path = `/orders/${id}/refunds/${refundId}/resolve`;
      await staff('post', path, { succeeded: true }).expect(409);
      await t.prisma.refund.update({
        where: { id: refundId },
        data: { createdAt: new Date(Date.now() - 2 * MINUTE) },
      });
      await reconcile();
      expect((await view(id)).refunds).toMatchObject([{ status: 'PENDING', needsCheck: true }]);
      expect(gateway.refunds.size).toBe(sent + 1);
      await refund(id, { orderPaymentId, amount: '1' }).expect(409);

      const answers = await Promise.all([1, 2].map(() => staff('post', path, { succeeded: true })));
      expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await view(id)).toMatchObject({ paymentStatus: 'REFUNDED', refundedTotal: '160' });
    });

    it('can be repeated after the provider refused it', async () => {
      const { id, paymentId: orderPaymentId } = await paidOrder();
      gateway.refundMode = 'failed';
      const res = await refund(id, { orderPaymentId, amount: '160' }).expect(201);
      expect(res.body.data).toMatchObject({
        paymentStatus: 'PAID',
        refunds: [{ status: 'FAILED', note: 'Balance too low' }],
        payments: [{ refundable: '160' }],
      });
      await refund(id, { orderPaymentId, amount: '160', channel: 'MANUAL' }).expect(201);
      expect((await view(id)).paymentStatus).toBe('REFUNDED');
    });

    it('needs the permission to refund', async () => {
      const { id, paymentId: orderPaymentId } = await paidOrder();
      for (const role of ['Manager', 'Cashier']) {
        const employee = await hire(t, owner, a.tenantId, role, [a.branchId]);
        await refund(id, { orderPaymentId, amount: '1' }, employee).expect(403);
      }
      const body = { orderPaymentId, amount: '1', channel: 'MANUAL', reason: 'x' };
      await staff('post', `/orders/${id}/refunds`, body, ownerB, b).expect(404);
      // A payment of another order is not a way in.
      const other = await paidOrder();
      await refund(id, { orderPaymentId: other.paymentId, amount: '1' }).expect(400);
      await refund(id, {
        orderPaymentId: other.paymentId,
        amount: '1',
        channel: 'MANUAL',
      }).expect(404);
    });

    it('records cash that staff gave back', async () => {
      const id = await order('CASH_ON_DELIVERY');
      for (const status of ['CONFIRMED', 'PROCESSING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERED']) {
        await staff('post', `/orders/${id}/status`, { status }).expect(200);
      }
      const paid = await staff('post', `/orders/${id}/payments`, {}).expect(201);
      const orderPaymentId = paid.body.data.payments[0].id;
      await refund(id, { orderPaymentId, amount: '50' }).expect(400);
      const res = await refund(id, { orderPaymentId, amount: '50', channel: 'MANUAL' }).expect(201);
      expect(res.body.data).toMatchObject({
        paymentStatus: 'PARTIALLY_REFUNDED',
        refundedTotal: '50',
      });
    });
  });
});
