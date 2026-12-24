import { type SubscriptionDto } from '@zylvexa/contracts';
import { SubscriptionLifecycleService } from '../src/modules/subscriptions/subscription-lifecycle.service';
import { SubscriptionPaymentsService } from '../src/modules/subscriptions/subscription-payments.service';
import { FakeSslcommerz } from './fake-sslcommerz';
import {
  auth,
  createProduct,
  createTenant,
  createTestApp,
  hire,
  key,
  register,
  type Session,
  type TestContext,
  uniqueEmail,
} from './utils';

const DAY = 24 * 3600 * 1000;
const BILLING = {
  name: 'Demo Traders',
  phone: '01712-345678',
  address: 'House 12, Road 5',
  city: 'Dhaka',
};

/** Phase 7 acceptance: subscriptions and feature limits are enforced by the server. */
describe('Subscriptions (e2e)', () => {
  const gateway = new FakeSslcommerz();
  let t: TestContext;
  let owner: Session;
  let a: Awaited<ReturnType<typeof createTenant>>;
  let shops = 0;

  type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
  const call = (method: Method, path: string, body?: object, as = owner) =>
    t
      .http()
      [method](`/api/v1${path}`)
      .set(auth(as, a.tenantId))
      .set('idempotency-key', key())
      .send(body);
  const state = async (): Promise<SubscriptionDto> =>
    (await call('get', '/subscription').expect(200)).body.data;
  const choose = (planCode: string, interval = 'MONTH') =>
    call('post', '/subscription/plan', { planCode, interval });
  const callback = (message: object) =>
    t.http().post('/api/v1/webhooks/subscriptions/sslcommerz').type('form').send(message);
  const work = () => t.app.get(SubscriptionLifecycleService).run();
  const branch = (code: string) => call('post', '/branches', { name: `Branch ${code}`, code });

  /** Opens the payment page of the open invoice and returns our name for the attempt. */
  async function open(): Promise<string> {
    const { openInvoice } = await state();
    const res = await call('post', `/subscription/invoices/${openInvoice!.id}/pay`).expect(200);
    return new URL(res.body.data.redirectUrl).searchParams.get('ref')!;
  }
  async function pay(): Promise<void> {
    const reference = await open();
    gateway.pay(reference);
    await callback(gateway.callback(reference)).expect(200);
  }
  /** Moves the running period, and what was paid for, so that it ends in `days`. */
  async function endsIn(days: number): Promise<void> {
    const s = await t.prisma.tenantSubscription.findUniqueOrThrow({
      where: { tenantId: a.tenantId },
    });
    const by = Date.now() + days * DAY - s.periodEnd.getTime();
    const moved = (date: Date | null) => date && new Date(date.getTime() + by);
    await t.prisma.tenantSubscription.update({
      where: { tenantId: a.tenantId },
      data: { periodEnd: moved(s.periodEnd)!, startedAt: moved(s.startedAt)! },
    });
    const paid = await t.prisma.subscriptionInvoice.findMany({
      where: { tenantId: a.tenantId, status: 'PAID' },
    });
    for (const { id, periodStart, periodEnd } of paid) {
      await t.prisma.subscriptionInvoice.update({
        where: { id },
        data: { periodStart: moved(periodStart), periodEnd: moved(periodEnd) },
      });
    }
  }
  /** A business that has paid for a month. */
  async function subscribed(plan: string): Promise<void> {
    await call('put', '/subscription/billing-details', BILLING).expect(200);
    await choose(plan).expect(200);
    await pay();
    await endsIn(30);
  }
  const notices = async () =>
    (
      await t.prisma.outboxEvent.findMany({
        where: { tenantId: a.tenantId, type: 'subscription.notice' },
        orderBy: { createdAt: 'asc' },
      })
    ).map((e) => (e.payload as { notice: string }).notice);

  beforeAll(async () => {
    await gateway.listen(Number(new URL(process.env.SSLCOMMERZ_SANDBOX_URL!).port));
    t = await createTestApp();
    owner = await register(t, 'subscriber');
  });
  beforeEach(async () => {
    gateway.down = false;
    a = await createTenant(t, owner, `Shop ${++shops}`);
  });
  afterAll(async () => {
    await gateway.close();
    await t.app.close();
  });

  it('starts with a trial, and shows it only to the owner', async () => {
    const s = await state();
    expect(s).toMatchObject({
      status: 'TRIALING',
      planCode: 'BUSINESS',
      usage: { branches: 1, users: 1, products: 0, domains: 0 },
      limits: { branches: null, users: null },
      openInvoice: null,
      onlinePayment: { isTest: true },
    });
    expect(new Date(s.periodEnd).getTime()).toBeCloseTo(Date.now() + 14 * DAY, -5);
    expect(s.plans.map((p) => p.code)).toEqual(['STARTER', 'GROWTH', 'BUSINESS']);
    const admin = await hire(t, owner, a.tenantId, 'Admin');
    for (const path of ['/subscription', '/subscription/invoices']) {
      await call('get', path, undefined, admin).expect(403);
    }
    await call('post', '/subscription/cancel', {}, admin).expect(403);
    const me = await call('get', '/auth/me', undefined, admin).expect(200);
    expect(me.body.data.activeTenant.subscription.status).toBe('TRIALING');
  });

  it('starts the paid period after the trial, once, however often the payment is reported', async () => {
    const { periodEnd: trialEnd } = await state();
    const chosen = await choose('GROWTH').expect(200);
    expect(chosen.body.data.openInvoice).toMatchObject({ kind: 'NEW', total: '2490', credit: '0' });
    const { id } = chosen.body.data.openInvoice;
    // The same choice again does not make another invoice.
    expect((await choose('GROWTH').expect(200)).body.data.openInvoice.id).toBe(id);
    await call('post', `/subscription/invoices/${id}/pay`).expect(400);
    await call('put', '/subscription/billing-details', { ...BILLING, phone: 'x' }).expect(400);
    await call('put', '/subscription/billing-details', BILLING).expect(200);

    const reference = await open();
    expect(await open()).toBe(reference);
    expect(gateway.sessions.get(reference)!.fields).toMatchObject({
      total_amount: '2490.00',
      cus_name: BILLING.name,
      cus_city: 'Dhaka',
      success_url: 'http://admin.zylvexa.test/subscription/return',
      ipn_url: 'http://api.zylvexa.test/api/v1/webhooks/subscriptions/sslcommerz',
    });
    // Nothing is paid yet, whatever a message claims.
    await callback({ ...gateway.callback(reference), status: 'VALID' }).expect(400);
    expect((await state()).payment).toBe('PENDING');

    gateway.pay(reference);
    const message = gateway.callback(reference);
    const answers = await Promise.all(Array.from({ length: 6 }, () => callback(message)));
    expect(answers.every((r) => r.status === 200)).toBe(true);

    const s = await state();
    expect(s).toMatchObject({
      status: 'ACTIVE',
      planCode: 'GROWTH',
      openInvoice: null,
      payment: 'NONE',
      limits: { branches: 3, users: 10, products: 2000, domains: 1 },
    });
    const days = (new Date(s.periodEnd).getTime() - new Date(trialEnd).getTime()) / DAY;
    expect(days).toBeGreaterThanOrEqual(28);
    expect(days).toBeLessThanOrEqual(31);
    const invoices = await call('get', '/subscription/invoices').expect(200);
    expect(invoices.body.data).toEqual([
      expect.objectContaining({
        id,
        status: 'PAID',
        periodStart: trialEnd,
        periodEnd: s.periodEnd,
        billedTo: 'Demo Traders\nHouse 12, Road 5\nDhaka\n01712-345678',
      }),
    ]);
    const emails = { where: { tenantId: a.tenantId, type: 'subscription.paid' } };
    expect(await t.prisma.outboxEvent.count(emails)).toBe(1);
  });

  it('enforces the limits, also for requests that come at the same time', async () => {
    await subscribed('GROWTH');
    const branches = await Promise.all(['B2', 'B3', 'B4', 'B5', 'B6'].map((c) => branch(c)));
    expect(branches.map((r) => r.status).sort()).toEqual([201, 201, 403, 403, 403]);
    const refused = branches.find((r) => r.status === 403)!;
    expect(refused.body.error).toMatchObject({
      code: 'PLAN_LIMIT_REACHED',
      details: [{ limit: 'branches', allowed: 3, used: 3 }],
    });
    // An inactive branch makes room for one, and needs room to come back.
    const id = branches.find((r) => r.status === 201)!.body.data.id;
    await call('patch', `/branches/${id}`, { isActive: false }).expect(200);
    await branch('B7').expect(201);
    await call('patch', `/branches/${id}`, { isActive: true }).expect(403);
    await call('patch', `/branches/${id}`, { name: 'Closed' }).expect(200);

    const domain = (name: string) => call('post', '/tenants/current/domains', { domain: name });
    const first = await domain(`shop${shops}.example.com`).expect(201);
    await domain(`other${shops}.example.com`).expect(403);
    await call('delete', `/tenants/current/domains/${first.body.data.id}`).expect(200);
    await domain(`other${shops}.example.com`).expect(201);
  });

  it('counts invitations and archived products as they should', async () => {
    await subscribed('STARTER');
    const roles = await call('get', '/roles').expect(200);
    const roleIds = [roles.body.data.find((r: { name: string }) => r.name === 'Admin').id];
    const invite = (email: string) => call('post', '/invitations', { email, roleIds });
    const second = uniqueEmail('second');
    await invite(second).expect(201);
    // A new invitation for the same person replaces the first one.
    await invite(second).expect(201);
    const third = await invite(uniqueEmail('third')).expect(201);
    await invite(uniqueEmail('fourth')).expect(403);
    await call('delete', `/invitations/${third.body.data.id}`).expect(200);
    const hired = await hire(t, owner, a.tenantId, 'Cashier');
    const members = await call('get', '/members').expect(200);
    const { id } = members.body.data.find((m: { email: string }) => m.email === hired.email);
    await call('patch', `/members/${id}/status`, { status: 'SUSPENDED' }).expect(200);
    await invite(uniqueEmail('fifth')).expect(201);
    await call('patch', `/members/${id}/status`, { status: 'ACTIVE' }).expect(403);

    await t.prisma.product.createMany({
      data: Array.from({ length: 199 }, (_, i) => ({
        tenantId: a.tenantId,
        name: `P${i}`,
        slug: `p-${i}`,
      })),
    });
    const last = await createProduct(t, owner, a.tenantId, 'LAST-1');
    const extra = { name: 'Extra', variants: [{ sku: 'X-1', name: 'Default', price: '1' }] };
    await call('post', '/products', extra).expect(403);
    await call('delete', `/products/${last.productId}`).expect(200);
    await call('post', '/products', extra).expect(201);
    await call('patch', `/products/${last.productId}`, { status: 'ACTIVE' }).expect(403);
  });

  it('charges an upgrade less what is left, and starts it at once', async () => {
    await subscribed('STARTER');
    const length = await t.prisma.subscriptionInvoice
      .findFirstOrThrow({ where: { tenantId: a.tenantId } })
      .then((i) => (i.periodEnd!.getTime() - i.periodStart!.getTime()) / DAY);
    await endsIn(length / 2);
    const s = (await choose('GROWTH').expect(200)).body.data as SubscriptionDto;
    expect(s.openInvoice).toMatchObject({ kind: 'UPGRADE', price: '2490' });
    expect(Number(s.openInvoice!.credit)).toBeCloseTo(495, 0);
    expect(Number(s.openInvoice!.total)).toBeCloseTo(1995, 0);
    // Not paid yet, so nothing has changed.
    expect(s.planCode).toBe('STARTER');
    await branch('B2').expect(403);
    await pay();
    const after = await state();
    expect(after.planCode).toBe('GROWTH');
    expect(new Date(after.periodEnd).getTime()).toBeGreaterThan(Date.now() + 27 * DAY);
    await branch('B2').expect(201);
    // The credit cannot be used twice: only what was paid for the running period counts.
    const business = after.plans.find((p) => p.code === 'BUSINESS')!.offers[0];
    expect(business.change).toBe('UPGRADE');
    expect(Number(business.credit)).toBeCloseTo(2490, 0);
  });

  it('gives less only at the end of the period, but counts its limits from now on', async () => {
    await subscribed('GROWTH');
    const second = await branch('B2').expect(201);
    const refused = await choose('STARTER').expect(409);
    expect(refused.body.error.details).toEqual([{ exceeded: ['branches'] }]);
    await call('patch', `/branches/${second.body.data.id}`, { isActive: false }).expect(200);
    const s = (await choose('STARTER').expect(200)).body.data as SubscriptionDto;
    expect(s).toMatchObject({
      planCode: 'GROWTH',
      next: { planName: 'Starter', interval: 'MONTH' },
      openInvoice: null,
      limits: { branches: 1 },
    });
    await branch('B3').expect(403);

    await endsIn(5);
    await work();
    expect((await state()).openInvoice).toMatchObject({ kind: 'RENEWAL', total: '990' });
    // Changing one's mind replaces the invoice.
    const back = (await choose('GROWTH').expect(200)).body.data as SubscriptionDto;
    expect(back).toMatchObject({ next: null, openInvoice: { planName: 'Growth', total: '2490' } });
    await branch('B3').expect(201);
  });

  it('renews, warns, and keeps the days of a late payment', async () => {
    await subscribed('STARTER');
    await work();
    expect(await notices()).toEqual([]);
    await endsIn(6);
    await Promise.all([work(), work()]);
    await work();
    expect(await notices()).toEqual(['ENDING']);
    expect((await state()).openInvoice).toMatchObject({ kind: 'RENEWAL', status: 'OPEN' });

    await endsIn(-3);
    const late = await state();
    expect(late.status).toBe('PAST_DUE');
    await work();
    expect(await notices()).toEqual(['ENDING', 'PAST_DUE']);
    await createProduct(t, owner, a.tenantId, 'LATE-1');
    await pay();
    const s = await state();
    expect(s.status).toBe('ACTIVE');
    const days = (new Date(s.periodEnd).getTime() - new Date(late.periodEnd).getTime()) / DAY;
    expect(days).toBeLessThanOrEqual(31);
    await work();
    expect(await notices()).toHaveLength(2);
  });

  it('can only be viewed after the grace period, until it is paid', async () => {
    await subscribed('STARTER');
    const host = `${a.slug}.zylvexa.test`;
    await call('put', '/online-store', {
      acceptsOrders: true,
      warehouseId: a.warehouseId,
      deliveryFee: '0',
      deliveryZones: [],
      returnDays: 0,
    }).expect(200);
    const terminal = await call('post', '/pos/terminals', {
      warehouseId: a.warehouseId,
      name: 'Till',
      code: 'T1',
    }).expect(201);
    const till = { terminalId: terminal.body.data.id, openingCash: '0' };
    const session = (await call('post', '/pos/sessions', till).expect(201)).body.data.id;
    const { productId } = await createProduct(t, owner, a.tenantId, 'OLD-1');

    // The dates alone decide: no worker has run.
    await endsIn(-8);
    expect((await state()).status).toBe('SUSPENDED');
    await call('get', '/products').expect(200);
    for (const [method, path, body] of [
      ['post', '/products', {}],
      ['patch', `/products/${productId}`, { name: 'New name' }],
      ['post', '/invitations', {}],
      ['post', '/pos/sessions', till],
      ['put', '/online-store', {}],
    ] as const) {
      const res = await call(method, path, body).expect(402);
      expect(res.body.error.code).toBe('SUBSCRIPTION_INACTIVE');
    }
    // What makes it smaller, or finishes the day at the till, still works.
    await call('post', `/pos/sessions/${session}/close`, { countedCash: '0' }).expect(200);
    await call('delete', `/products/${productId}`).expect(200);
    const store = await t.http().get('/api/v1/storefront/tenant').set('x-storefront-host', host);
    expect(store.body.data.acceptsOrders).toBe(false);

    await work();
    expect(await notices()).toEqual(['ENDED']);
    await choose('STARTER').expect(200);
    await pay();
    const s = await state();
    expect(s.status).toBe('ACTIVE');
    // The days without service are not charged.
    expect(new Date(s.periodEnd).getTime()).toBeGreaterThan(Date.now() + 27 * DAY);
    await createProduct(t, owner, a.tenantId, 'NEW-1');
  });

  it('ends a trial and a cancelled subscription without a grace period', async () => {
    await endsIn(2);
    await work();
    await endsIn(-0.01);
    expect((await state()).status).toBe('SUSPENDED');
    await work();
    expect(await notices()).toEqual(['ENDING', 'ENDED']);

    a = await createTenant(t, owner, `Shop ${++shops}`);
    await subscribed('STARTER');
    await endsIn(5);
    await work();
    const cancelled = await call('post', '/subscription/cancel').expect(200);
    expect(cancelled.body.data).toMatchObject({
      status: 'ACTIVE',
      cancelAtPeriodEnd: true,
      openInvoice: null,
    });
    await work();
    expect((await state()).openInvoice).toBeNull();
    await call('post', '/subscription/resume').expect(200);
    await work();
    expect((await state()).openInvoice).toMatchObject({ kind: 'RENEWAL' });
    await call('post', '/subscription/cancel').expect(200);
    await endsIn(-0.01);
    expect((await state()).status).toBe('CANCELLED');
    await branch('B2').expect(402);
    await call('post', '/subscription/resume').expect(409);
  });

  it('finds payments that nobody reported, and never loses money it cannot place', async () => {
    await call('put', '/subscription/billing-details', BILLING).expect(200);
    await choose('STARTER').expect(200);
    const first = await open();
    gateway.fail(first);
    await call('post', '/subscription/payment-check').expect(200);
    const second = await open();
    expect(second).not.toBe(first);
    gateway.down = true;
    await call('post', '/subscription/payment-check').expect(200);
    expect((await state()).payment).toBe('PENDING');
    gateway.down = false;
    gateway.pay(second);
    await t.prisma.subscriptionPayment.updateMany({
      where: { reference: second },
      data: { createdAt: new Date(Date.now() - 6 * 60_000), checkedAt: null },
    });
    await work();
    expect((await state()).status).toBe('ACTIVE');

    // Another choice replaces the invoice while its payment page is still open somewhere.
    await endsIn(30);
    await choose('GROWTH').expect(200);
    const old = await open();
    await choose('BUSINESS').expect(200);
    gateway.pay(old);
    await callback(gateway.callback(old)).expect(200);
    const s = await state();
    expect(s).toMatchObject({ planCode: 'STARTER', payment: 'REVIEW' });

    a = await createTenant(t, owner, `Shop ${++shops}`);
    await call('put', '/subscription/billing-details', BILLING).expect(200);
    await choose('STARTER').expect(200);
    const less = await open();
    gateway.pay(less, { amount: '10.00' });
    await callback(gateway.callback(less)).expect(200);
    expect(await state()).toMatchObject({ status: 'TRIALING', payment: 'REVIEW' });
    const { openInvoice } = await state();
    await call('post', `/subscription/invoices/${openInvoice!.id}/pay`).expect(409);
  });

  it('takes payments that the platform records by hand', async () => {
    const chosen = await choose('STARTER', 'YEAR').expect(200);
    const number = Number(chosen.body.data.openInvoice.number.slice(4));
    const payments = t.app.get(SubscriptionPaymentsService);
    const record = () => payments.recordManual(number, `BANK-${number}`);
    const results = await Promise.allSettled([record(), record()]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const s = await state();
    expect(s).toMatchObject({ status: 'ACTIVE', interval: 'YEAR' });
    expect(new Date(s.periodEnd).getTime()).toBeGreaterThan(Date.now() + 370 * DAY);
  });

  it('voids what was asked for but not paid in time', async () => {
    await choose('GROWTH').expect(200);
    await branch('B2').expect(201);
    await t.prisma.subscriptionInvoice.updateMany({
      where: { tenantId: a.tenantId },
      data: { dueAt: new Date(Date.now() - 1000) },
    });
    await work();
    expect(await state()).toMatchObject({ openInvoice: null, limits: { branches: null } });
  });

  it('keeps invoices and payments of other businesses apart', async () => {
    await call('put', '/subscription/billing-details', BILLING).expect(200);
    const { id } = (await choose('STARTER').expect(200)).body.data.openInvoice;
    const rival = await register(t, 'rival');
    const other = await createTenant(t, rival, 'Rival');
    const as = auth(rival, other.tenantId);
    await t.http().get(`/api/v1/subscription/invoices/${id}`).set(as).expect(404);
    await t.http().post(`/api/v1/subscription/invoices/${id}/pay`).set(as).expect(404);
    await t.http().get('/api/v1/subscription').set(auth(rival, a.tenantId)).expect(403);
    const list = await t.http().get('/api/v1/subscription/invoices').set(as).expect(200);
    expect(list.body.data).toEqual([]);
  });
});
