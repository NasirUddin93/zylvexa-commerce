import { type OrderDto } from '@zylvexa/contracts';
import { ShipmentsService } from '../src/modules/shipments/shipments.service';
import { FAKE_KEYS, FakeSteadfast } from './fake-steadfast';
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
  phone: '+880 1712-345678',
  line1: 'House 12, Road 5',
  city: 'Dhaka',
  countryCode: 'BD',
};
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** Shipments, delivery zones and returns (rest of Phase 6). */
describe('Shipping and returns (e2e)', () => {
  const courier = new FakeSteadfast();
  let t: TestContext;
  let owner: Session;
  let ownerB: Session;
  let a: Awaited<ReturnType<typeof createTenant>>;
  let b: Awaited<ReturnType<typeof createTenant>>;
  let shopper: Shopper;
  let other: Shopper;
  let variantId: string;
  let secondId: string;

  type Method = 'get' | 'post' | 'put';

  const shop = (method: Method, path: string, body?: object, as = shopper, k = key()) =>
    t
      .http()
      [method](`/api/v1/storefront${path}`)
      .set('x-storefront-host', as.host)
      .set('authorization', `Bearer ${as.token}`)
      .set('idempotency-key', k)
      .send(body);
  const staff = (method: Method, path: string, body?: object, as = owner, tenant = a, k = key()) =>
    t
      .http()
      [method](`/api/v1${path}`)
      .set(auth(as, tenant.tenantId))
      .set('idempotency-key', k)
      .send(body);

  async function signUp(): Promise<Shopper> {
    const host = `${a.slug}.zylvexa.test`;
    const res = await t
      .http()
      .post('/api/v1/storefront/auth/register')
      .set('x-storefront-host', host)
      .send({ email: uniqueEmail('shipper'), password: PASSWORD, name: 'Rahim Uddin' })
      .expect(201);
    return { host, token: res.body.data.token };
  }

  const settings = (more: object = {}) =>
    staff('put', '/online-store', {
      acceptsOrders: true,
      warehouseId: a.warehouseId,
      deliveryFee: '60',
      ...more,
    });
  const checkout = (expectedTotal: string, address: object = {}) =>
    shop('post', '/checkout', {
      expectedTotal,
      paymentMethod: 'CASH_ON_DELIVERY',
      shippingAddress: { ...ADDRESS, ...address },
    });
  const move = (id: string, status: string) =>
    staff('post', `/orders/${id}/status`, { status }).expect(200);
  const view = async (id: string): Promise<OrderDto> =>
    (await staff('get', `/orders/${id}`).expect(200)).body.data;

  /** Two of the first product and one of the second, 100 BDT each; delivery costs 60. */
  async function order(until = 'READY_TO_SHIP', address: object = {}): Promise<string> {
    await shop('put', `/cart/items/${variantId}`, { quantity: 2 }).expect(200);
    await shop('put', `/cart/items/${secondId}`, { quantity: 1 }).expect(200);
    const { id } = (await checkout('360', address).expect(201)).body.data;
    for (const status of ['CONFIRMED', 'PROCESSING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERED']) {
      await move(id, status);
      if (status === until) break;
    }
    return id;
  }

  const book = (id: string, k = key()) =>
    staff('post', `/orders/${id}/shipments`, { courier: 'STEADFAST' }, owner, a, k);
  /** What the worker does, as if the last look was long ago. */
  async function look(): Promise<void> {
    await t.prisma.shipment.updateMany({
      data: { checkedAt: null, createdAt: new Date(Date.now() - HOUR) },
    });
    await t.app.get(ShipmentsService).checkOpen();
  }
  const stock = async (id = variantId) =>
    (
      await t.prisma.inventoryBalance.findFirstOrThrow({
        where: { tenantId: a.tenantId, variantId: id },
      })
    ).onHand;

  beforeAll(async () => {
    await courier.listen(4597);
    t = await createTestApp();
    owner = await register(t, 'ship-owner');
    ownerB = await register(t, 'ship-owner-b');
    a = await createTenant(t, owner, 'Ship Shop A');
    b = await createTenant(t, ownerB, 'Ship Shop B');
    await settings().expect(200);
    ({ variantId } = await createProduct(t, owner, a.tenantId, 'SHIP-1'));
    ({ variantId: secondId } = await createProduct(t, owner, a.tenantId, 'SHIP-2'));
    for (const id of [variantId, secondId]) {
      await adjust(t, owner, a.tenantId, a.warehouseId, id, 1000).expect(201);
    }
    shopper = await signUp();
    other = await signUp();
  });
  beforeEach(() => {
    courier.down = false;
    courier.mode = 'accept';
  });
  afterAll(async () => {
    await t.app.close();
    await courier.close();
  });

  describe('delivery zones', () => {
    const zones = [
      { name: 'Inside Dhaka', fee: '40', areas: ['Dhaka', ' dhaka  city '] },
      { name: 'Remote', fee: '150', areas: ['Bandarban'] },
    ];

    afterAll(() => settings({ deliveryZones: [] }).expect(200));

    it('charges the fee of the place, whatever the shopper claims', async () => {
      const saved = await settings({ deliveryZones: zones }).expect(200);
      expect(saved.body.data.deliveryZones[0]).toEqual({
        name: 'Inside Dhaka',
        fee: '40',
        areas: ['Dhaka', 'dhaka city'],
      });
      await shop('put', `/cart/items/${variantId}`, { quantity: 1 }).expect(200);
      const cart = await shop('get', '/cart').expect(200);
      expect(cart.body.data).toMatchObject({ total: '160.00', deliveryZones: [{ fee: '40' }, {}] });

      await checkout('160').expect(409);
      const near = await checkout('140', { city: 'DHAKA City' }).expect(201);
      expect(near.body.data).toMatchObject({ deliveryFee: '40', total: '140' });
      await shop('put', `/cart/items/${variantId}`, { quantity: 1 }).expect(200);
      const far = { city: 'Thanchi', region: 'Bandarban' };
      expect((await checkout('140', far).expect(409)).body.error.details[0].total).toBe('250.00');
      await checkout('250', far).expect(201);
    });

    it('keeps the zones when they are left out and refuses a place with two fees', async () => {
      expect((await settings().expect(200)).body.data.deliveryZones).toHaveLength(2);
      const twice = [...zones, { name: 'Again', fee: '10', areas: ['DHAKA'] }];
      await settings({ deliveryZones: twice }).expect(400);
      await settings({ deliveryZones: [{ name: 'Empty', fee: '1', areas: [' '] }] }).expect(400);
      expect((await settings().expect(200)).body.data.deliveryZones).toHaveLength(2);
    });
  });

  describe('courier account', () => {
    it('is needed for a booking and never shows its keys', async () => {
      const id = await order();
      await book(id).expect(409);
      await staff('put', '/courier-account', { isEnabled: true }).expect(400);
      await staff('put', '/courier-account', { isEnabled: true, apiKey: 'x' }).expect(400);
      const wrong = { isEnabled: true, ...FAKE_KEYS, secretKey: 'wrong' };
      const refused = await staff('put', '/courier-account', wrong).expect(400);
      expect(refused.body.message).toBe('Steadfast does not accept these keys');
      courier.down = true;
      await staff('put', '/courier-account', { isEnabled: true, ...FAKE_KEYS }).expect(409);
      courier.down = false;
      expect((await staff('get', '/courier-account').expect(200)).body.data.hasKeys).toBe(false);
      const saved = await staff('put', '/courier-account', {
        isEnabled: true,
        ...FAKE_KEYS,
      }).expect(200);
      expect(saved.body.data).toEqual({
        courier: 'STEADFAST',
        isEnabled: true,
        hasKeys: true,
        unavailable: null,
      });
      const row = await t.prisma.courierAccount.findFirstOrThrow();
      const logs = await t.prisma.auditLog.findMany({ where: { tenantId: a.tenantId } });
      expect(saved.text + JSON.stringify([row, logs])).not.toContain(FAKE_KEYS.secretKey);

      const manager = await hire(t, owner, a.tenantId, 'Manager', [a.branchId]);
      await staff('get', '/courier-account', undefined, manager).expect(403);
      const seen = await staff('get', '/shipments/couriers', undefined, manager).expect(200);
      expect(seen.body.data).toEqual({ steadfast: true });
      const theirs = await staff('get', '/courier-account', undefined, ownerB, b).expect(200);
      expect(theirs.body.data).toMatchObject({ isEnabled: false, hasKeys: false });
    });
  });

  describe('shipments', () => {
    it('books once and follows the parcel until the order is delivered', async () => {
      const id = await order();
      const before = courier.parcels.size;
      const k = key();
      const booked = (await book(id, k).expect(201)).body.data as OrderDto;
      await book(id, k).expect(201);
      await book(id).expect(409);
      expect(courier.parcels.size).toBe(before + 1);
      const [shipment] = booked.shipments;
      expect(shipment).toMatchObject({ status: 'BOOKED', codAmount: '360', needsCheck: false });
      expect(shipment.trackingUrl).toContain(shipment.trackingNumber);
      expect(courier.parcels.get(shipment.reference)!.fields).toMatchObject({
        recipient_phone: '01712345678',
        recipient_address: 'House 12, Road 5, Dhaka',
        cod_amount: 360,
      });

      // The goods leave the stock when staff hand the parcel over, not before.
      const onHand = await stock();
      courier.set(shipment.reference, 'pending');
      await look();
      expect(await view(id)).toMatchObject({ status: 'READY_TO_SHIP' });
      await move(id, 'SHIPPED');
      expect(await stock()).toBe(onHand - 2);
      const own = (await shop('get', `/orders/${id}`).expect(200)).body.data;
      expect(own.shipment).toEqual({
        courierName: 'Steadfast',
        trackingNumber: shipment.trackingNumber,
        trackingUrl: shipment.trackingUrl,
      });

      courier.set(shipment.reference, 'delivered_approval_pending');
      await look();
      expect(await view(id)).toMatchObject({ status: 'SHIPPED' });
      courier.set(shipment.reference, 'delivered');
      await Promise.all([look(), look(), look()]);
      const done = await view(id);
      expect(done).toMatchObject({ status: 'DELIVERED', paymentStatus: 'UNPAID' });
      expect(done.shipments[0]).toMatchObject({ status: 'DELIVERED', courierStatus: 'delivered' });
      expect(done.history.filter((h) => h.toStatus === 'DELIVERED')).toHaveLength(1);
      expect(await stock()).toBe(onHand - 2);
    });

    it('moves stock once when a parcel is delivered before staff mark it as shipped', async () => {
      const id = await order();
      const { reference } = ((await book(id).expect(201)).body.data as OrderDto).shipments[0];
      const onHand = await stock();
      courier.set(reference, 'delivered');
      await Promise.all([look(), look()]);
      expect((await view(id)).history.slice(-2).map((h) => [h.toStatus, h.isAutomatic])).toEqual([
        ['SHIPPED', true],
        ['DELIVERED', true],
      ]);
      expect(await stock()).toBe(onHand - 2);
    });

    it('never books again after an answer was lost', async () => {
      const id = await order();
      courier.mode = 'lost';
      const before = courier.parcels.size;
      const [lost] = ((await book(id).expect(201)).body.data as OrderDto).shipments;
      expect(lost).toMatchObject({ status: 'BOOKING', trackingNumber: null });
      courier.mode = 'accept';
      await book(id).expect(409);
      await staff('post', `/orders/${id}/cancel`, {}).expect(409);
      await look();
      const [found] = (await view(id)).shipments;
      expect(found).toMatchObject({ status: 'BOOKED', courierStatus: 'in_review' });
      expect(courier.parcels.size).toBe(before + 1);
    });

    it('says why a booking was refused and allows another try', async () => {
      const id = await order();
      courier.mode = 'refuse';
      const [refused] = ((await book(id).expect(201)).body.data as OrderDto).shipments;
      expect(refused).toMatchObject({ status: 'REFUSED' });
      expect(refused.note).toContain('The number is blocked.');
      courier.mode = 'accept';
      expect(((await book(id).expect(201)).body.data as OrderDto).shipments[0].status).toBe(
        'BOOKED',
      );
      const abroad = await order('READY_TO_SHIP', { phone: '+1 212 555 0100' });
      await book(abroad).expect(409);
      expect((await view(abroad)).shipments).toEqual([]);
    });

    it('must be cancelled before the order is', async () => {
      const id = await order();
      const [{ id: shipmentId }] = ((await book(id).expect(201)).body.data as OrderDto).shipments;
      await staff('post', `/orders/${id}/cancel`, {}).expect(409);
      const path = `/orders/${id}/shipments/${shipmentId}/cancel`;
      await staff('post', path, {}, ownerB, b).expect(404);
      await staff('post', path, {}).expect(200);
      await staff('post', path, {}).expect(409);
      expect((await shop('get', `/orders/${id}`).expect(200)).body.data.shipment).toBeNull();
      await staff('post', `/orders/${id}/cancel`, {}).expect(200);
    });

    it('fails the delivery when the parcel comes back, without touching stock', async () => {
      const id = await order();
      const { reference } = ((await book(id).expect(201)).body.data as OrderDto).shipments[0];
      await move(id, 'SHIPPED');
      const onHand = await stock();
      courier.set(reference, 'cancelled');
      await look();
      expect(await view(id)).toMatchObject({
        status: 'FAILED',
        shipments: [{ status: 'RETURNED' }],
      });
      expect(await stock()).toBe(onHand);
    });

    it('records another courier and shows it to whoever tracks the order', async () => {
      const id = await order();
      const body = { courier: 'OTHER', courierName: 'Rider Karim', trackingNumber: 'K-7' };
      await staff('post', `/orders/${id}/shipments`, { courier: 'OTHER' }).expect(400);
      const link = { ...body, trackingUrl: 'javascript:alert(1)' };
      await staff('post', `/orders/${id}/shipments`, link).expect(400);
      await staff('post', `/orders/${id}/shipments`, body).expect(201);
      await move(id, 'SHIPPED');
      const { number } = await view(id);
      const tracked = await t
        .http()
        .post('/api/v1/storefront/orders/track')
        .set('x-storefront-host', shopper.host)
        .send({ number, phone: '01712345678' })
        .expect(200);
      expect(tracked.body.data.shipment).toEqual({
        courierName: 'Rider Karim',
        trackingNumber: 'K-7',
        trackingUrl: null,
      });
      await move(id, 'DELIVERED');
      expect((await view(id)).shipments[0].status).toBe('DELIVERED');
    });

    it('changes nothing while the courier does not answer', async () => {
      const id = await order();
      const [{ id: shipmentId }] = ((await book(id).expect(201)).body.data as OrderDto).shipments;
      courier.down = true;
      await staff('post', `/orders/${id}/shipments/${shipmentId}/check`).expect(409);
      await look();
      expect((await view(id)).shipments[0].status).toBe('BOOKED');
    });
  });

  describe('returns', () => {
    const items = (quantity: number, id = variantId) => [{ variantId: id, quantity }];
    const ask = (id: string, body: object = {}, as = shopper) =>
      shop('post', `/orders/${id}/returns`, { reason: 'DAMAGED', items: items(1), ...body }, as);
    const act = (id: string, returnId: string, action: string, body: object = {}, k = key()) =>
      staff('post', `/orders/${id}/returns/${returnId}/${action}`, body, owner, a, k);
    const arrived = (restock: number, discard: number, id = variantId) => ({
      items: [{ variantId: id, restock, discard }],
    });

    it('is offered to customers only as long as the store allows', async () => {
      const id = await order('DELIVERED');
      await ask(id).expect(409);
      await settings({ returnDays: 7 }).expect(200);
      const own = (await shop('get', `/orders/${id}`).expect(200)).body.data;
      expect(own.returnable).toEqual([
        { variantId, quantity: 2 },
        { variantId: secondId, quantity: 1 },
      ]);
      await ask(id, {}, other).expect(404);
      await ask(id, { reason: 'NOT_DELIVERED' }).expect(400);
      await ask(id, { items: items(3) }).expect(409);
      await ask(id, { items: [...items(1), ...items(1)] }).expect(400);

      const late = await order('DELIVERED');
      await t.prisma.$executeRaw`ALTER TABLE order_status_history DISABLE TRIGGER USER`;
      await t.prisma.orderStatusHistory.updateMany({
        where: { orderId: late },
        data: { createdAt: new Date(Date.now() - 8 * DAY) },
      });
      await t.prisma.$executeRaw`ALTER TABLE order_status_history ENABLE TRIGGER USER`;
      await ask(late).expect(409);
      await ask(await order('SHIPPED')).expect(409);
    });

    it('restocks only what staff inspected and found good, and only once', async () => {
      const id = await order('DELIVERED');
      const asked = (await ask(id, { items: items(2), note: 'Box was wet' }).expect(201)).body.data;
      expect(asked.returns).toMatchObject([{ status: 'REQUESTED', note: 'Box was wet' }]);
      expect(asked.returnable).toEqual([{ variantId: secondId, quantity: 1 }]);
      const returnId = asked.returns[0].id;
      const onHand = await stock();
      await act(id, returnId, 'receive', arrived(1, 1)).expect(409);
      await act(id, returnId, 'decision', { approved: true, reply: 'Bring it to us' }).expect(200);
      await act(id, returnId, 'decision', { approved: false }).expect(409);
      expect(await stock()).toBe(onHand);

      await act(id, returnId, 'receive', arrived(2, 1)).expect(409);
      await act(id, returnId, 'receive', arrived(0, 0)).expect(400);
      await act(id, returnId, 'receive', arrived(1, 0, secondId)).expect(400);
      const k = key();
      const tries = await Promise.all([
        act(id, returnId, 'receive', arrived(1, 1), k),
        act(id, returnId, 'receive', arrived(1, 1)),
        act(id, returnId, 'receive', arrived(1, 1)),
      ]);
      expect(tries.filter((r) => r.status === 200)).toHaveLength(1);
      expect(await stock()).toBe(onHand + 1);
      const done = await view(id);
      expect(done).toMatchObject({
        status: 'PARTIALLY_RETURNED',
        returns: [{ status: 'RECEIVED', value: '200.00', byCustomer: true }],
        returnable: [{ variantId: secondId, quantity: 1 }],
      });
      const moves = await t.prisma.inventoryMovement.findMany({ where: { referenceId: returnId } });
      expect(moves).toMatchObject([{ type: 'RETURN', quantity: 1 }]);

      // The rest comes back too, and the money goes back for exactly one return.
      const rest = { reason: 'CHANGED_MIND', items: items(1, secondId) };
      const created = (await staff('post', `/orders/${id}/returns`, rest).expect(201)).body.data;
      const second = created.returns[0].id;
      expect(created.returns[0]).toMatchObject({ status: 'APPROVED', byCustomer: false });
      await act(id, second, 'receive', arrived(1, 0, secondId)).expect(200);
      expect((await view(id)).status).toBe('RETURNED');
      const paid = (await staff('post', `/orders/${id}/payments`, {}).expect(201)).body.data;
      const refund = {
        orderPaymentId: paid.payments[0].id,
        amount: '200',
        channel: 'MANUAL',
        reason: 'Return',
      };
      const unknown = { ...refund, orderReturnId: '01890000-0000-7000-8000-000000000000' };
      await staff('post', `/orders/${id}/refunds`, unknown).expect(404);
      const back = await staff('post', `/orders/${id}/refunds`, {
        ...refund,
        orderReturnId: returnId,
      }).expect(201);
      expect(back.body.data.refunds[0].orderReturnId).toBe(returnId);
    });

    it('frees the goods again when a return is rejected or cancelled', async () => {
      const id = await order('DELIVERED');
      const first = (await ask(id, { items: items(2) }).expect(201)).body.data.returns[0].id;
      await ask(id, { items: items(1) }).expect(409);
      await act(id, first, 'decision', { approved: false, reply: 'Used' }).expect(200);
      const second = (await ask(id, { items: items(2) }).expect(201)).body.data.returns[1];
      expect(second.reply).toBeNull();
      await act(id, second.id, 'cancel').expect(200);
      const own = (await shop('get', `/orders/${id}`).expect(200)).body.data;
      expect(own).toMatchObject({ status: 'DELIVERED', returns: [{ reply: 'Used' }, {}] });
      expect(own.returnable[0].quantity).toBe(2);
      const mails = await t.prisma.outboxEvent.findMany({
        where: { type: 'order.return_decided', payload: { path: ['orderId'], equals: id } },
      });
      expect(mails).toHaveLength(1);
    });

    it('takes back a parcel that was not delivered', async () => {
      const id = await order('SHIPPED');
      const body = { reason: 'NOT_DELIVERED', note: 'Refused at the door', items: items(2) };
      await staff('post', `/orders/${id}/returns`, body).expect(409);
      await move(id, 'FAILED');
      const onHand = await stock();
      const made = (await staff('post', `/orders/${id}/returns`, body).expect(201)).body.data;
      await act(id, made.returns[0].id, 'receive', arrived(2, 0)).expect(200);
      expect(await stock()).toBe(onHand + 2);
      expect((await view(id)).status).toBe('FAILED');
      // Notes of staff are internal.
      expect((await shop('get', `/orders/${id}`).expect(200)).body.data.returns[0].note).toBeNull();
    });

    it('stays inside the business and its permissions', async () => {
      const id = await order('DELIVERED');
      const body = { reason: 'DAMAGED', items: items(1) };
      await staff('post', `/orders/${id}/returns`, body, ownerB, b).expect(404);
      const cashier = await hire(t, owner, a.tenantId, 'Cashier', [a.branchId]);
      await staff('post', `/orders/${id}/returns`, body, cashier).expect(403);
      expect((await staff('get', '/returns', undefined, ownerB, b)).body.data).toEqual([]);
      expect((await staff('get', '/shipments', undefined, ownerB, b)).body.data).toEqual([]);
      const list = await staff('get', '/returns?status=RECEIVED').expect(200);
      expect(list.body.data[0]).toMatchObject({ customerName: 'Rahim Uddin', status: 'RECEIVED' });
      const parcels = await staff('get', '/shipments?search=Rider&status=DELIVERED').expect(200);
      expect(parcels.body.data).toEqual([]);
      const byNumber = await staff('get', '/shipments?search=k-7').expect(200);
      expect(byNumber.body.data[0]).toMatchObject({ recipient: { city: 'Dhaka' } });
    });
  });
});
