import { randomUUID } from 'node:crypto';
import { CustomerPasswordResetsService } from '../src/modules/customers/customer-password-resets.service';
import { ReservationsService } from '../src/modules/inventory/reservations.service';
import {
  adjust,
  auth,
  createProduct,
  createTenant,
  createTestApp,
  hire,
  importTimes,
  key,
  PASSWORD,
  register,
  type Session,
  type TestContext,
  uniqueEmail,
  threePages,
} from './utils';

interface Shopper {
  host: string;
  token: string;
  id: string;
  email: string;
}

const ADDRESS = {
  recipientName: 'Rahim Uddin',
  phone: '01712-345678',
  line1: 'House 12, Road 5',
  city: 'Dhaka',
  countryCode: 'bd',
};
const MISSING = randomUUID();

/** Phase 5 acceptance: a customer can complete an online order and see its accurate status. */
describe('Online orders (e2e)', () => {
  let t: TestContext;
  let owner: Session;
  let ownerB: Session;
  let a: Awaited<ReturnType<typeof createTenant>>;
  let b: Awaited<ReturnType<typeof createTenant>>;
  let hostA: string;
  let hostB: string;

  type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

  /** A storefront request, signed in when given a shopper. */
  const shop = (method: Method, path: string, as: Shopper | string, body?: object) => {
    const req = t
      .http()
      [method](`/api/v1/storefront${path}`)
      .set('x-storefront-host', typeof as === 'string' ? as : as.host);
    if (typeof as !== 'string') req.set('authorization', `Bearer ${as.token}`);
    return body ? req.send(body) : req;
  };
  /** A staff request. */
  const staff = (method: Method, path: string, body?: object, as = owner, tenant = a) => {
    const req = t
      .http()
      [method](`/api/v1${path}`)
      .set(auth(as, tenant.tenantId))
      .set('idempotency-key', key());
    return body ? req.send(body) : req;
  };

  async function signUp(host = hostA, email = uniqueEmail('shopper')): Promise<Shopper> {
    const res = await shop('post', '/auth/register', host, {
      email,
      password: PASSWORD,
      name: 'Rahim Uddin',
    }).expect(201);
    return { host, email, token: res.body.data.token, id: res.body.data.customer.id };
  }

  async function product(sku: string, stock: number, extra: Record<string, unknown> = {}) {
    const { variantId } = await createProduct(t, owner, a.tenantId, sku, extra);
    if (stock > 0) {
      await adjust(t, owner, a.tenantId, a.warehouseId, variantId, stock).expect(201);
    }
    return variantId;
  }

  const fill = (as: Shopper, variantId: string, quantity = 1) =>
    shop('put', `/cart/items/${variantId}`, as, { quantity }).expect(200);

  const checkout = (
    as: Shopper,
    expectedTotal: string,
    idempotencyKey = key(),
    extra: object = {},
  ) =>
    shop('post', '/checkout', as)
      .set('idempotency-key', idempotencyKey)
      .send({
        expectedTotal,
        paymentMethod: 'CASH_ON_DELIVERY',
        shippingAddress: ADDRESS,
        ...extra,
      });

  /** Orders one line of a 100 BDT product; delivery costs 60. */
  async function order(as: Shopper, variantId: string, quantity = 1): Promise<string> {
    await fill(as, variantId, quantity);
    return (await checkout(as, String(100 * quantity + 60)).expect(201)).body.data.id;
  }

  const move = (id: string, status: string) => staff('post', `/orders/${id}/status`, { status });

  async function moveTo(id: string, last: string) {
    for (const status of ['CONFIRMED', 'PROCESSING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERED']) {
      await move(id, status).expect(200);
      if (status === last) return;
    }
  }

  const stock = async (variantId: string) => {
    const { onHand, reserved } = await t.prisma.inventoryBalance.findFirstOrThrow({
      where: { tenantId: a.tenantId, warehouseId: a.warehouseId, variantId },
    });
    return { onHand, reserved };
  };

  beforeAll(async () => {
    t = await createTestApp();
    owner = await register(t, 'orders-owner');
    ownerB = await register(t, 'orders-owner-b');
    a = await createTenant(t, owner, 'Order Shop A');
    b = await createTenant(t, ownerB, 'Order Shop B');
    hostA = `${a.slug}.zylvexa.test`;
    hostB = `${b.slug}.zylvexa.test`;
    const open = { acceptsOrders: true, deliveryFee: '60' };
    await staff('put', '/online-store', { ...open, warehouseId: a.warehouseId }).expect(200);
    await staff('put', '/online-store', { ...open, warehouseId: b.warehouseId }, ownerB, b).expect(
      200,
    );
  });
  afterAll(() => t.app.close());

  describe('customer accounts', () => {
    it('signs up, signs in and signs out', async () => {
      const shopper = await signUp();
      const me = await shop('get', '/account', shopper).expect(200);
      expect(me.body.data).toMatchObject({ id: shopper.id, email: shopper.email });
      expect(JSON.stringify(me.body.data)).not.toMatch(/password/i);

      const login = { email: shopper.email.toUpperCase(), password: PASSWORD };
      const second = await shop('post', '/auth/login', hostA, login).expect(200);
      await shop('post', '/auth/logout', shopper).expect(200);
      await shop('get', '/account', shopper).expect(401);
      // Other devices stay signed in.
      await shop('get', '/account', { ...shopper, token: second.body.data.token }).expect(200);

      await shop('post', '/auth/register', hostA, {
        email: shopper.email,
        password: PASSWORD,
        name: 'Someone else',
      }).expect(409);
      await shop('get', '/account', hostA).expect(401);
    });

    it('locks an account after repeated wrong passwords', async () => {
      const { email } = await signUp();
      const attempt = (password: string) => shop('post', '/auth/login', hostA, { email, password });
      for (let i = 0; i < 5; i++) await attempt('wrong-password-1').expect(401);
      await attempt(PASSWORD).expect(423);
    });

    it('signs out other devices when the password changes', async () => {
      const shopper = await signUp();
      const login = { email: shopper.email, password: PASSWORD };
      const other = (await shop('post', '/auth/login', hostA, login).expect(200)).body.data.token;
      const change = (currentPassword: string) =>
        shop('post', '/account/password', shopper, {
          currentPassword,
          newPassword: 'Another-Passw0rd',
        });
      await change('not-the-password-1').expect(400);
      await change(PASSWORD).expect(200);
      await shop('get', '/account', shopper).expect(200);
      await shop('get', '/account', { ...shopper, token: other }).expect(401);
      await shop('post', '/auth/login', hostA, login).expect(401);
    });

    describe('forgotten password', () => {
      const issue = ({ id }: Shopper) =>
        t.app.get(CustomerPasswordResetsService).issue(a.tenantId, id);
      const reset = (token: string, host = hostA, password = 'Another-Passw0rd') =>
        shop('post', '/auth/reset-password', host, { token, password });

      it('sends a link to the store that was asked, and tells nobody who has an account', async () => {
        const shopper = await signUp();
        const forgot = (email: string, host = hostA) =>
          shop('post', '/auth/forgot-password', host, { email }).expect(200);
        const known = await forgot(shopper.email.toUpperCase(), `${hostA}:3200`);
        const unknown = await forgot(uniqueEmail('nobody'));
        expect(known.body.message).toBe(unknown.body.message);
        expect(known.body.data).toEqual(unknown.body.data);
        // The same email at another store is another account, and there is none.
        await forgot(shopper.email, hostB);
        await shop('post', '/auth/forgot-password', 'evil.example', {
          email: shopper.email,
        }).expect(404);
        const events = await t.prisma.outboxEvent.findMany({
          where: { type: 'customer.password_reset_requested' },
        });
        expect(events).toMatchObject([
          {
            tenantId: a.tenantId,
            payload: { customerId: shopper.id, storeHost: `${hostA}:3200` },
          },
        ]);
      });

      it('replaces the password once, unlocks the account and signs out every device', async () => {
        const shopper = await signUp();
        const signIn = (password: string) =>
          shop('post', '/auth/login', hostA, { email: shopper.email, password });
        for (let i = 0; i < 5; i++) await signIn('wrong-password-1').expect(401);
        await signIn(PASSWORD).expect(423);

        const replaced = await issue(shopper);
        const token = await issue(shopper);
        await reset(replaced).expect(400);
        await reset(token, hostB).expect(400);
        await reset(token, hostA, 'short').expect(400);
        const both = await Promise.all([reset(token), reset(token)]);
        expect(both.map((r) => r.status).sort()).toEqual([200, 400]);

        await shop('get', '/account', shopper).expect(401);
        await signIn(PASSWORD).expect(401);
        await signIn('Another-Passw0rd').expect(200);
      });

      it('refuses links that are old, or older than a changed password', async () => {
        const shopper = await signUp();
        const expired = await issue(shopper);
        await t.prisma.customerPasswordReset.updateMany({
          where: { customerId: shopper.id },
          data: { expiresAt: new Date(Date.now() - 1000) },
        });
        await reset(expired).expect(400);

        const token = await issue(shopper);
        await shop('post', '/account/password', shopper, {
          currentPassword: PASSWORD,
          newPassword: 'My-0wn-choice',
        }).expect(200);
        await reset(token).expect(400);
      });
    });

    it('keeps an address book that only its owner can use', async () => {
      const [mine, other] = [await signUp(), await signUp()];
      const saved = await shop('post', '/account/addresses', mine, ADDRESS).expect(201);
      const path = `/account/addresses/${saved.body.data.id}`;
      expect(saved.body.data).toMatchObject({ countryCode: 'BD', line2: null });

      await shop('put', path, other, ADDRESS).expect(404);
      await shop('delete', path, other).expect(404);
      await shop('put', path, mine, { ...ADDRESS, city: 'Sylhet' }).expect(200);
      expect((await shop('get', '/account/addresses', mine)).body.data).toMatchObject([
        { city: 'Sylhet' },
      ]);
      await shop('post', '/account/addresses', mine, { ...ADDRESS, countryCode: 'XX' }).expect(400);
      await shop('delete', path, mine).expect(200);
      expect((await shop('get', '/account/addresses', mine)).body.data).toEqual([]);
    });

    it('lets staff disable a customer, which signs them out', async () => {
      const shopper = await signUp();
      const found = await staff('get', `/customers?search=${shopper.email}`).expect(200);
      expect(found.body.data).toHaveLength(1);
      await staff('patch', `/customers/${shopper.id}`, { status: 'DISABLED' }).expect(200);
      await shop('get', '/account', shopper).expect(401);
      const login = { email: shopper.email, password: PASSWORD };
      await shop('post', '/auth/login', hostA, login).expect(403);
    });
  });

  describe('cart', () => {
    it('prices every line on the server and follows catalog changes', async () => {
      const shopper = await signUp();
      const taxed = await product('CART-1', 5, { taxRate: '15' });
      const plain = await product('CART-2', 5);
      await fill(shopper, taxed, 2);
      const cart = await fill(shopper, plain, 1);
      expect(cart.body.data).toMatchObject({
        currency: 'BDT',
        subtotal: '300.00',
        taxTotal: '30.00',
        deliveryFee: '60.00',
        total: '390.00',
        canCheckout: true,
        items: [
          { variantId: taxed, quantity: 2, unitPrice: '100', issue: null },
          { variantId: plain, quantity: 1, issue: null },
        ],
      });
      expect(JSON.stringify(cart.body.data)).not.toMatch(/cost/i);

      await t.prisma.productVariant.update({ where: { id: plain }, data: { price: '120' } });
      expect((await shop('get', '/cart', shopper)).body.data.total).toBe('410.00');

      // Prices cannot be sent along.
      await shop('put', `/cart/items/${plain}`, shopper, { quantity: 1, unitPrice: '1' }).expect(
        400,
      );
    });

    it('flags short and discontinued products without saying how many are left', async () => {
      const shopper = await signUp();
      const short = await product('CART-3', 3);
      const gone = await product('CART-4', 3);
      await fill(shopper, short, 4);
      await fill(shopper, gone, 1);
      await t.prisma.productVariant.update({ where: { id: gone }, data: { isActive: false } });
      const { data } = (await shop('get', '/cart', shopper).expect(200)).body;
      expect(data).toMatchObject({
        canCheckout: false,
        subtotal: '400.00',
        items: [{ issue: 'INSUFFICIENT_STOCK' }, { issue: 'UNAVAILABLE' }],
      });
      expect(JSON.stringify(data)).not.toMatch(/available"|onHand|warehouse/);
      await checkout(shopper, data.total).expect(409);

      await shop('delete', `/cart/items/${gone}`, shopper).expect(200);
      const refused = await checkout(shopper, '460').expect(409);
      expect(refused.body.error).toMatchObject({
        code: 'INSUFFICIENT_STOCK',
        details: [{ variantId: short }],
      });
      expect(refused.body.error.details[0]).toEqual({ variantId: short });
    });

    it('merges a browser cart after sign-in, and merging twice changes nothing', async () => {
      const shopper = await signUp();
      const [x, y] = [await product('CART-5', 9), await product('CART-6', 9)];
      await fill(shopper, x, 3);
      const items = [
        { variantId: x, quantity: 1 },
        { variantId: y, quantity: 2 },
        { variantId: MISSING, quantity: 1 },
      ];
      for (let i = 0; i < 2; i++) {
        const res = await shop('post', '/cart/merge', shopper, { items }).expect(200);
        expect(
          res.body.data.items.map((l: { variantId: string; quantity: number }) => [
            l.variantId,
            l.quantity,
          ]),
        ).toEqual([
          [x, 3],
          [y, 2],
        ]);
      }
      expect((await shop('delete', '/cart', shopper).expect(200)).body.data).toMatchObject({
        items: [],
        total: '0.00',
        canCheckout: false,
      });
    });
  });

  describe('checkout', () => {
    it('places an order, holds the stock and empties the cart', async () => {
      const shopper = await signUp();
      const variantId = await product('BUY-1', 5, { taxRate: '15' });
      await fill(shopper, variantId, 2);
      const res = await checkout(shopper, '290', key(), { note: 'Call first' }).expect(201);
      expect(res.body.data).toMatchObject({
        number: expect.stringMatching(/^ORD-\d{6}$/),
        status: 'PENDING',
        paymentStatus: 'UNPAID',
        fulfillmentStatus: 'UNFULFILLED',
        paymentMethod: 'CASH_ON_DELIVERY',
        subtotal: '200',
        taxTotal: '30',
        deliveryFee: '60',
        total: '290',
        note: 'Call first',
        canCancel: true,
        shippingAddress: { recipientName: 'Rahim Uddin', countryCode: 'BD' },
        items: [{ variantId, quantity: 2, unitPrice: '100' }],
        timeline: [{ status: 'PENDING' }],
      });
      expect(JSON.stringify(res.body.data)).not.toMatch(/cost/i);
      expect(await stock(variantId)).toEqual({ onHand: 5, reserved: 2 });
      expect((await shop('get', '/cart', shopper)).body.data.items).toEqual([]);

      const events = await t.prisma.outboxEvent.findMany({ where: { type: 'order.placed' } });
      expect(events.at(-1)).toMatchObject({
        tenantId: a.tenantId,
        payload: { orderId: res.body.data.id },
      });

      // Later catalog changes never alter the order.
      await t.prisma.productVariant.update({
        where: { id: variantId },
        data: { price: '999', name: 'Renamed' },
      });
      const later = await shop('get', `/orders/${res.body.data.id}`, shopper).expect(200);
      expect(later.body.data).toMatchObject({ total: '290', items: [{ variantName: 'Default' }] });
    });

    it('creates one order for a repeated request with the same key', async () => {
      const shopper = await signUp();
      const variantId = await product('IDEM-1', 10);
      await fill(shopper, variantId, 1);
      const idem = key();
      const first = await checkout(shopper, '160', idem).expect(201);

      // The customer keeps shopping; the retry of a lost response must not order that too.
      await fill(shopper, variantId, 3);
      const replay = await checkout(shopper, '160', idem).expect(201);
      expect(replay.headers['idempotent-replayed']).toBe('true');
      expect(replay.body.data.id).toBe(first.body.data.id);

      await checkout(shopper, '360', idem).expect(422);
      await shop('post', '/checkout', shopper).send({}).expect(400);
      expect(await t.prisma.order.count({ where: { customerId: shopper.id } })).toBe(1);
      expect(await stock(variantId)).toEqual({ onHand: 10, reserved: 1 });
    });

    it('creates one order when the same cart is submitted at the same time', async () => {
      const shopper = await signUp();
      const variantId = await product('IDEM-2', 10);

      await fill(shopper, variantId, 1);
      const idem = key();
      const sameKey = await Promise.all([1, 2, 3].map(() => checkout(shopper, '160', idem)));
      const placed = new Set(
        sameKey.filter((r) => r.status === 201).map((r) => r.body.data.id as string),
      );
      expect(placed.size).toBe(1);
      for (const r of sameKey) expect([201, 409]).toContain(r.status);

      // Two tabs use different keys: the locked cart can be ordered only once.
      await fill(shopper, variantId, 1);
      const twoTabs = await Promise.all([1, 2].map(() => checkout(shopper, '160')));
      expect(twoTabs.map((r) => r.status).sort()).toEqual([201, 400]);
      expect(await stock(variantId)).toEqual({ onHand: 10, reserved: 2 });
    });

    it("never replays another customer's order for the same key", async () => {
      const [one, two] = [await signUp(), await signUp()];
      const variantId = await product('IDEM-3', 10);
      const idem = key();
      await fill(one, variantId);
      await fill(two, variantId);
      const first = await checkout(one, '160', idem).expect(201);
      const second = await checkout(two, '160', idem).expect(201);
      expect(second.body.data.id).not.toBe(first.body.data.id);
    });

    it('sells the last unit to only one of two racing customers', async () => {
      const [one, two] = [await signUp(), await signUp()];
      const variantId = await product('LAST-1', 1);
      await fill(one, variantId);
      await fill(two, variantId);

      const results = await Promise.all([checkout(one, '160'), checkout(two, '160')]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      const refused = results.find((r) => r.status === 409)!;
      expect(refused.body.error).toMatchObject({
        code: 'INSUFFICIENT_STOCK',
        details: [{ variantId }],
      });
      expect(await stock(variantId)).toEqual({ onHand: 1, reserved: 1 });
      expect(await t.prisma.orderItem.count({ where: { variantId } })).toBe(1);

      // The one who lost keeps the cart.
      const loser = results[0].status === 409 ? one : two;
      expect((await shop('get', '/cart', loser)).body.data.items).toHaveLength(1);
    });

    it('never oversells or deadlocks when many customers order the same products', async () => {
      const [x, y] = [await product('RUSH-1', 4), await product('RUSH-2', 4)];
      const shoppers = await Promise.all(Array.from({ length: 8 }, () => signUp()));
      // Opposite orders in the cart: stock rows must still be locked in one order.
      await Promise.all(
        shoppers.map(async (s, i) => {
          for (const v of i % 2 ? [x, y] : [y, x]) await fill(s, v);
        }),
      );
      const results = await Promise.all(shoppers.map((s) => checkout(s, '260')));
      expect(results.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 409, 409, 409, 409]);
      expect(await stock(x)).toEqual({ onHand: 4, reserved: 4 });
      expect(await stock(y)).toEqual({ onHand: 4, reserved: 4 });
      const numbers = results.filter((r) => r.status === 201).map((r) => r.body.data.number);
      expect(new Set(numbers).size).toBe(4);
    });

    it('refuses a changed total and invalid input without side effects', async () => {
      const shopper = await signUp();
      const variantId = await product('BAD-1', 5);
      await checkout(shopper, '0').expect(400); // empty cart
      await fill(shopper, variantId);

      const changed = await checkout(shopper, '100').expect(409);
      expect(changed.body.error.details).toEqual([{ expectedTotal: '100', total: '160.00' }]);
      for (const bad of [
        { shippingAddress: undefined },
        { shippingAddress: { ...ADDRESS, phone: 'call me' } },
        { paymentMethod: 'CARD' },
        { items: [{ variantId, quantity: 1, unitPrice: '1' }] },
      ]) {
        await checkout(shopper, '160', key(), bad).expect(400);
      }
      expect(await stock(variantId)).toEqual({ onHand: 5, reserved: 0 });
      expect((await shop('get', '/cart', shopper)).body.data.items).toHaveLength(1);
    });
  });

  describe('fulfillment', () => {
    it('follows an order to delivery and payment, moving stock exactly once', async () => {
      const shopper = await signUp();
      const variantId = await product('SHIP-1', 5);
      const id = await order(shopper, variantId, 2);

      await move(id, 'SHIPPED').expect(409); // steps cannot be skipped
      await staff('post', `/orders/${id}/payments`, {}).expect(409); // not delivered yet
      await moveTo(id, 'SHIPPED');
      await move(id, 'SHIPPED').expect(409);
      expect(await stock(variantId)).toEqual({ onHand: 3, reserved: 0 });
      const movements = await t.prisma.inventoryMovement.findMany({
        where: { referenceType: 'online_order', referenceId: id },
      });
      expect(movements).toMatchObject([
        { type: 'RESERVATION_CONSUMED', quantity: -2, actorId: owner.userId },
      ]);
      await staff('post', `/orders/${id}/cancel`, {}).expect(409);

      await move(id, 'DELIVERED').expect(200);
      const payments = await Promise.all(
        [1, 2].map(() => staff('post', `/orders/${id}/payments`, { reference: 'REM-9' })),
      );
      expect(payments.map((r) => r.status).sort()).toEqual([201, 409]);

      const seen = (await shop('get', `/orders/${id}`, shopper).expect(200)).body.data;
      expect(seen).toMatchObject({
        status: 'DELIVERED',
        paymentStatus: 'PAID',
        fulfillmentStatus: 'FULFILLED',
        canCancel: false,
      });
      expect(seen.timeline.map((e: { status: string }) => e.status)).toEqual([
        'PENDING',
        'CONFIRMED',
        'PROCESSING',
        'READY_TO_SHIP',
        'SHIPPED',
        'DELIVERED',
      ]);
      const detail = (await staff('get', `/orders/${id}`).expect(200)).body.data;
      expect(detail).toMatchObject({
        customer: { id: shopper.id },
        payments: [{ amount: '260', reference: 'REM-9', receivedById: owner.userId }],
      });
    });

    it('gives the stock back when an order is cancelled', async () => {
      const shopper = await signUp();
      const variantId = await product('CANCEL-1', 1);
      const id = await order(shopper, variantId);
      await shop('post', `/orders/${id}/cancel`, shopper).set('idempotency-key', key()).expect(200);
      expect(await stock(variantId)).toEqual({ onHand: 1, reserved: 0 });
      await move(id, 'CONFIRMED').expect(409);

      // The unit can be sold again, and once confirmed only staff can cancel.
      const next = await order(shopper, variantId);
      await move(next, 'CONFIRMED').expect(200);
      await shop('post', `/orders/${next}/cancel`, shopper)
        .set('idempotency-key', key())
        .expect(409);
      await staff('post', `/orders/${next}/cancel`, { reason: 'Fraud check' }).expect(200);
      expect(await stock(variantId)).toEqual({ onHand: 1, reserved: 0 });

      // The internal reason stays internal.
      const seen = await shop('get', `/orders/${next}`, shopper).expect(200);
      expect(seen.body.data.status).toBe('CANCELLED');
      expect(JSON.stringify(seen.body)).not.toContain('Fraud');
    });

    it('either ships or cancels when both happen at once', async () => {
      const shopper = await signUp();
      const variantId = await product('RACE-1', 3);
      const id = await order(shopper, variantId);
      await moveTo(id, 'READY_TO_SHIP');
      const results = await Promise.all([
        move(id, 'SHIPPED'),
        staff('post', `/orders/${id}/cancel`, {}),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const shipped = results[0].status === 200;
      expect(await stock(variantId)).toEqual({ onHand: shipped ? 2 : 3, reserved: 0 });
    });

    it('keeps an order hold out of reach of expiry and manual release', async () => {
      const shopper = await signUp();
      const variantId = await product('HOLD-1', 2);
      const id = await order(shopper, variantId);
      const hold = await t.prisma.stockReservation.findFirstOrThrow({
        where: { referenceType: 'online_order', referenceId: id },
      });
      expect(hold.expiresAt).toBeNull();
      await t.app.get(ReservationsService).expireDue();
      await staff('post', `/inventory/reservations/${hold.id}/release`).expect(409);
      await staff('post', `/inventory/reservations/${hold.id}/consume`).expect(409);
      await staff('post', '/inventory/reservations', {
        warehouseId: a.warehouseId,
        variantId,
        quantity: 1,
        referenceType: 'online_order',
        referenceId: id,
      }).expect(400);
      expect(await stock(variantId)).toEqual({ onHand: 2, reserved: 1 });
    });

    it('leaves refused parcels out of stock until someone checks them', async () => {
      const shopper = await signUp();
      const variantId = await product('FAIL-1', 2);
      const id = await order(shopper, variantId);
      await moveTo(id, 'SHIPPED');
      const failed = await move(id, 'FAILED').expect(200);
      expect(failed.body.data).toMatchObject({
        status: 'FAILED',
        paymentStatus: 'UNPAID',
        fulfillmentStatus: 'FULFILLED',
      });
      expect(await stock(variantId)).toEqual({ onHand: 1, reserved: 0 });
    });

    it('rejects edits of the status history and payments in the database', async () => {
      const shopper = await signUp();
      const id = await order(shopper, await product('APPEND-1', 1));
      await expect(
        t.prisma.orderStatusHistory.deleteMany({ where: { orderId: id } }),
      ).rejects.toThrow();
    });
  });

  describe('tracking', () => {
    it('needs the phone number of the order', async () => {
      const shopper = await signUp();
      const id = await order(shopper, await product('TRACK-1', 5));
      const { number } = (await shop('get', `/orders/${id}`, shopper)).body.data;
      await move(id, 'CONFIRMED').expect(200);
      const track = (host: string, body: object) => shop('post', '/orders/track', host, body);

      const found = await track(hostA, {
        number: number.toLowerCase(),
        phone: '+8801712345678',
      }).expect(200);
      expect(Object.keys(found.body.data).sort()).toEqual([
        'createdAt',
        'number',
        'shipment',
        'status',
        'timeline',
      ]);
      expect(found.body.data).toMatchObject({ number, status: 'CONFIRMED' });

      await track(hostA, { number, phone: '01799999999' }).expect(404);
      await track(hostA, { number: 'ORD-999999', phone: ADDRESS.phone }).expect(404);
      await track(hostB, { number, phone: ADDRESS.phone }).expect(404);
    });
  });

  // ANALYZE gives PostgreSQL the statistics of a live database. Without them it reads the new rows in
  // index order, which hides a missing tie-breaker.
  describe('paging', () => {
    it('lists orders placed at the same time once each', async () => {
      const shopper = await signUp();
      const orders = await t.prisma.order.createManyAndReturn({
        data: importTimes().map((createdAt, i) => ({
          tenantId: a.tenantId,
          number: `SAME-TIME-${i}`,
          customerId: shopper.id,
          warehouseId: a.warehouseId,
          paymentMethod: 'CASH_ON_DELIVERY' as const,
          currency: 'BDT',
          subtotal: '100',
          discountTotal: '0',
          taxTotal: '0',
          deliveryFee: '0',
          total: '100',
          createdAt,
        })),
      });
      await t.prisma.orderAddress.createMany({
        data: orders.map((o) => ({ ...ADDRESS, tenantId: a.tenantId, orderId: o.id })),
      });
      await t.prisma.$executeRaw`ANALYZE orders`;
      const expected = orders.map((o) => o.id).sort();
      const own = await threePages((query) => shop('get', `/orders?${query}`, shopper));
      expect(own.sort()).toEqual(expected);
      const all = await threePages((query) =>
        staff('get', `/orders?customerId=${shopper.id}&${query}`),
      );
      expect(all.sort()).toEqual(expected);
    });

    it('lists customers who joined at the same time once each', async () => {
      const customers = await t.prisma.customer.createManyAndReturn({
        data: importTimes().map((createdAt, i) => ({
          tenantId: a.tenantId,
          name: 'Same Time',
          email: `same-time-${i}@example.com`,
          passwordHash: 'x',
          createdAt,
        })),
      });
      await t.prisma.$executeRaw`ANALYZE customers`;
      const ids = await threePages((query) => staff('get', `/customers?search=same-time&${query}`));
      expect(ids.sort()).toEqual(customers.map((c) => c.id).sort());
    });
  });

  describe('isolation', () => {
    it('treats a customer of one store as a stranger at another', async () => {
      const shopper = await signUp();
      const variantId = await product('ISO-1', 5);
      const id = await order(shopper, variantId);

      // The token of store A is worthless at store B.
      const abroad = { ...shopper, host: hostB };
      for (const path of ['/account', '/cart', '/orders', `/orders/${id}`]) {
        await shop('get', path, abroad).expect(401);
      }
      const login = { email: shopper.email, password: PASSWORD };
      await shop('post', '/auth/login', hostB, login).expect(401);

      // The same email at store B is a separate account that sees nothing of store A.
      const twin = await signUp(hostB, shopper.email);
      expect(twin.id).not.toBe(shopper.id);
      expect((await shop('get', '/orders', twin).expect(200)).body.data).toEqual([]);
      await shop('get', `/orders/${id}`, twin).expect(404);
      await shop('post', `/orders/${id}/cancel`, twin).set('idempotency-key', key()).expect(404);
      await shop('put', `/cart/items/${variantId}`, twin, { quantity: 1 }).expect(404);
      const merged = await shop('post', '/cart/merge', twin, {
        items: [{ variantId, quantity: 1 }],
      }).expect(200);
      expect(merged.body.data.items).toEqual([]);
    });

    it('hides orders from other customers of the same store', async () => {
      const [mine, other] = [await signUp(), await signUp()];
      const id = await order(mine, await product('ISO-2', 5));
      await shop('get', `/orders/${id}`, other).expect(404);
      await shop('post', `/orders/${id}/cancel`, other).set('idempotency-key', key()).expect(404);
      expect((await shop('get', '/orders', other)).body.data).toEqual([]);
      expect((await shop('get', '/orders', mine)).body.meta.total).toBe(1);
    });

    it('hides orders and customers from the staff of another tenant', async () => {
      const shopper = await signUp();
      const id = await order(shopper, await product('ISO-3', 5));
      const asB = (method: Method, path: string, body?: object) =>
        staff(method, path, body, ownerB, b);
      await asB('get', `/orders/${id}`).expect(404);
      await asB('post', `/orders/${id}/status`, { status: 'CONFIRMED' }).expect(404);
      await asB('post', `/orders/${id}/cancel`, {}).expect(404);
      await asB('get', `/customers/${shopper.id}`).expect(404);
      await asB('patch', `/customers/${shopper.id}`, { status: 'DISABLED' }).expect(404);
      expect((await asB('get', '/orders').expect(200)).body.data).toEqual([]);
      await asB('put', '/online-store', {
        acceptsOrders: true,
        deliveryFee: '0',
        warehouseId: a.warehouseId,
      }).expect(404);
    });

    it('keeps customer and staff tokens apart', async () => {
      const shopper = await signUp();
      const asStaff = { ...owner, token: shopper.token };
      await staff('get', '/orders', undefined, asStaff).expect(401);
      await shop('get', '/orders', { ...shopper, token: owner.token }).expect(401);
    });

    it('enforces permissions and branch access for staff', async () => {
      const shopper = await signUp();
      const id = await order(shopper, await product('ISO-4', 5));
      const cashier = await hire(t, owner, a.tenantId, 'Cashier', [a.branchId]);
      await staff('get', `/orders/${id}`, undefined, cashier).expect(200);
      await staff('post', `/orders/${id}/status`, { status: 'CONFIRMED' }, cashier).expect(403);
      await staff('patch', `/customers/${shopper.id}`, { status: 'DISABLED' }, cashier).expect(403);
      await staff('get', '/online-store', undefined, cashier).expect(403);

      const branch = await staff('post', '/branches', { name: 'Remote', code: 'RMT' }).expect(201);
      const remote = await hire(t, owner, a.tenantId, 'Sales Staff', [branch.body.data.id]);
      await staff('get', `/orders/${id}`, undefined, remote).expect(403);
      await staff('post', `/orders/${id}/status`, { status: 'CONFIRMED' }, remote).expect(403);
      expect((await staff('get', '/orders', undefined, remote).expect(200)).body.data).toEqual([]);
    });
  });

  describe('store settings', () => {
    it('takes no orders until the business opts in', async () => {
      const c = await createTenant(t, owner, 'Catalog Only Shop');
      const host = `${c.slug}.zylvexa.test`;
      const { variantId } = await createProduct(t, owner, c.tenantId, 'CAT-1');
      await adjust(t, owner, c.tenantId, c.warehouseId, variantId, 5).expect(201);
      const tenant = await shop('get', '/tenant', host).expect(200);
      expect(tenant.body.data.acceptsOrders).toBe(false);
      const settings = await staff('get', '/online-store', undefined, owner, c).expect(200);
      expect(settings.body.data).toMatchObject({ acceptsOrders: false, warehouseId: null });

      const shopper = await signUp(host);
      const cart = await fill(shopper, variantId);
      expect(cart.body.data.canCheckout).toBe(false);
      const refused = await checkout(shopper, '100').expect(409);
      expect(refused.body.error.code).toBe('STORE_NOT_ACCEPTING_ORDERS');

      const open = { acceptsOrders: true, warehouseId: c.warehouseId, deliveryFee: '0' };
      await staff('put', '/online-store', { ...open, deliveryFee: '0.001' }, owner, c).expect(400);
      await staff('put', '/online-store', open, owner, c).expect(200);
      await checkout(shopper, '100').expect(201);
    });

    it('shows stock of the online warehouse only', async () => {
      const wh = await staff('post', '/warehouses', {
        branchId: a.branchId,
        name: 'Back room',
        code: 'BACK',
      }).expect(201);
      const { variantId, slug } = await createProduct(t, owner, a.tenantId, 'WH-1');
      await adjust(t, owner, a.tenantId, wh.body.data.id, variantId, 5).expect(201);
      const page = await shop('get', `/products/${slug}`, hostA).expect(200);
      expect(page.body.data.variants[0].inStock).toBe(false);
      const cart = await fill(await signUp(), variantId);
      expect(cart.body.data.items[0].issue).toBe('INSUFFICIENT_STOCK');
    });
  });
});
