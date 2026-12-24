import { type OrderDto, type SalesFiguresDto, type SalesReportDto } from '@zylvexa/contracts';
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

const DAY = 24 * 60 * 60_000;
const dhakaDay = (offset = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', dateStyle: 'short' }).format(
    new Date(Date.now() + offset * DAY),
  );
/** Around now, also when the tests run at midnight. */
const NOW = { from: dhakaDay(-1), to: dhakaDay(1) };
const MARCH = { from: '2026-03-31', to: '2026-04-01' };

describe('Reports (e2e)', () => {
  let t: TestContext;
  let owner: Session;
  let ownerB: Session;
  let a: Awaited<ReturnType<typeof createTenant>>;
  let b: Awaited<ReturnType<typeof createTenant>>;
  let sylhet: { branchId: string; warehouseId: string };
  let shopper: { host: string; token: string };
  /** 100 BDT + 15% tax, cost 60. */
  let taxed: string;
  /** 50 BDT, without tax or cost price. */
  let plain: string;

  const staff = (method: 'get' | 'post' | 'put', path: string, body?: object, as = owner) =>
    t
      .http()
      [method](`/api/v1${path}`)
      .set(auth(as, as === ownerB ? b.tenantId : a.tenantId))
      .set('idempotency-key', key())
      .send(body);
  const report = (path: string, query: object = NOW, as = owner) =>
    staff('get', `/reports/${path}`, undefined, as).query(query);
  const data = async (path: string, query: object = NOW, as = owner) =>
    (await report(path, query, as).expect(200)).body.data;
  const sales = async (query: object = {}, as = owner): Promise<SalesReportDto> =>
    data('sales', { ...NOW, groupBy: 'day', ...query }, as);
  const online = async (): Promise<SalesFiguresDto> =>
    (await sales({ channel: 'ONLINE' })).totals[0];
  const move = async (id: string, ...statuses: string[]) => {
    for (const status of statuses) {
      await staff('post', `/orders/${id}/status`, { status }).expect(200);
    }
  };
  const shop = (method: 'post' | 'put', path: string, body: object) =>
    t
      .http()
      [method](`/api/v1/storefront${path}`)
      .set('x-storefront-host', shopper.host)
      .set('authorization', `Bearer ${shopper.token}`)
      .set('idempotency-key', key())
      .send(body);

  /** Two taxed products: 200 + 30 tax + 60 delivery. */
  async function ship(): Promise<string> {
    await shop('put', `/cart/items/${taxed}`, { quantity: 2 }).expect(200);
    const res = await shop('post', '/checkout', {
      expectedTotal: '290',
      paymentMethod: 'CASH_ON_DELIVERY',
      shippingAddress: {
        recipientName: 'Rahim Uddin',
        phone: '01712345678',
        line1: 'House 12',
        city: 'Dhaka',
        countryCode: 'BD',
      },
    }).expect(201);
    await move(res.body.data.id, 'CONFIRMED', 'PROCESSING', 'READY_TO_SHIP', 'SHIPPED');
    return res.body.data.id;
  }
  async function takeBack(id: string, restock: number, discard: number, reason = 'DAMAGED') {
    const made = await staff('post', `/orders/${id}/returns`, {
      reason,
      items: [{ variantId: taxed, quantity: restock + discard }],
    }).expect(201);
    const { returns } = made.body.data as OrderDto;
    await staff('post', `/orders/${id}/returns/${returns.at(-1)!.id}/receive`, {
      items: [{ variantId: taxed, restock, discard }],
    }).expect(200);
  }
  const collect = async (id: string): Promise<string> =>
    (await staff('post', `/orders/${id}/payments`, {}).expect(201)).body.data.payments[0].id;
  const refund = (id: string, orderPaymentId: string, amount: string) =>
    staff('post', `/orders/${id}/refunds`, {
      orderPaymentId,
      amount,
      channel: 'MANUAL',
      reason: 'Test',
    }).expect(201);
  /** Sales, revenue, cost, profit and tax. */
  const brief = (f: SalesFiguresDto) => [f.saleCount, f.revenue, f.cost, f.profit, f.tax];

  beforeAll(async () => {
    t = await createTestApp();
    owner = await register(t, 'report-owner');
    ownerB = await register(t, 'report-owner-b');
    a = await createTenant(t, owner, 'Report Shop');
    b = await createTenant(t, ownerB, 'Other Shop');
    const branch = await staff('post', '/branches', { name: 'Sylhet', code: 'SYL' }).expect(201);
    const branchId = branch.body.data.id;
    const wh = { branchId, name: 'Sylhet Store', code: 'SYL-WH' };
    const warehouse = await staff('post', '/warehouses', wh).expect(201);
    sylhet = { branchId, warehouseId: warehouse.body.data.id };
    await staff('put', '/online-store', {
      acceptsOrders: true,
      warehouseId: a.warehouseId,
      deliveryFee: '60',
    }).expect(200);
    ({ variantId: taxed } = await createProduct(t, owner, a.tenantId, 'TAXED', { taxRate: '15' }));
    ({ variantId: plain } = await createProduct(t, owner, a.tenantId, 'PLAIN', {
      name: '=Plain, "mug"',
      variants: [{ sku: 'PLAIN', name: 'Default', price: '50' }],
    }));
    await adjust(t, owner, a.tenantId, a.warehouseId, taxed, 100).expect(201);
    await adjust(t, owner, a.tenantId, sylhet.warehouseId, plain, 100).expect(201);
    const host = `${a.slug}.zylvexa.test`;
    const customer = await t
      .http()
      .post('/api/v1/storefront/auth/register')
      .set('x-storefront-host', host)
      .send({ email: uniqueEmail('buyer'), password: PASSWORD, name: 'Rahim Uddin' })
      .expect(201);
    shopper = { host, token: customer.body.data.token };
  });
  afterAll(() => t.app.close());

  it('counts an online order when it ships, and takes back what comes back', async () => {
    expect((await sales()).totals).toEqual([]);
    const id = await ship();
    expect((await sales()).totals).toEqual([
      {
        currency: 'BDT',
        saleCount: 1,
        quantity: 2,
        gross: '200.00',
        discounts: '0.00',
        returns: '0.00',
        deliveryFees: '60.00',
        refunds: '0.00',
        revenue: '260.00',
        cost: '120.00',
        profit: '140.00',
        tax: '30.00',
        uncostedQuantity: 0,
      },
    ]);
    // Being paid changes the payments, not the sales.
    await move(id, 'DELIVERED');
    const payment = await collect(id);
    expect(brief(await online())).toEqual([1, '260.00', '120.00', '140.00', '30.00']);

    // The damaged one is a loss: its cost stays.
    await takeBack(id, 1, 1);
    const returned = await online();
    expect(returned).toMatchObject({ quantity: 0, returns: '200.00' });
    expect(brief(returned)).toEqual([1, '60.00', '60.00', '0.00', '0.00']);

    // Of 260, 230 is for the goods and only the rest reduces the revenue again.
    await refund(id, payment, '260');
    expect(await online()).toMatchObject({ refunds: '30.00', revenue: '30.00', profit: '-30.00' });
  });

  it('gives the same result when the money goes back before the goods', async () => {
    const before = await online();
    const id = await ship();
    await move(id, 'DELIVERED');
    await refund(id, await collect(id), '260');
    expect(Number((await online()).refunds) - Number(before.refunds)).toBe(260);
    await takeBack(id, 1, 1);
    const after = await online();
    expect(Number(after.refunds) - Number(before.refunds)).toBe(30);
    expect(Number(after.revenue) - Number(before.revenue)).toBe(30);
    expect(after.tax).toBe('0.00');
  });

  it('undoes the sale when a delivery fails, and the cost when the goods are back', async () => {
    const before = await online();
    const id = await ship();
    await move(id, 'FAILED');
    const failed = await online();
    expect(failed).toMatchObject({
      saleCount: before.saleCount,
      quantity: before.quantity,
      revenue: before.revenue,
      tax: before.tax,
    });
    expect(Number(failed.cost) - Number(before.cost)).toBe(120);
    await takeBack(id, 2, 0, 'NOT_DELIVERED');
    expect(brief(await online())).toEqual(brief(before));
  });

  describe('with counter sales', () => {
    let manager: Session;
    let saleIds: string[];

    beforeAll(async () => {
      const till = { warehouseId: sylhet.warehouseId, name: 'Till', code: 'S1' };
      const terminal = await staff('post', '/pos/terminals', till).expect(201);
      const open = { terminalId: terminal.body.data.id, openingCash: '0' };
      const session = (await staff('post', '/pos/sessions', open).expect(201)).body.data.id;
      saleIds = [];
      for (const [quantity, discount, total] of [
        [3, '10', '140'],
        [1, '0', '50'],
        [2, '0', '100'],
      ] as const) {
        const res = await staff('post', `/pos/sessions/${session}/sales`, {
          expectedTotal: total,
          items: [{ variantId: plain, quantity, discount }],
          payments: [{ method: 'CASH', amount: total }],
        }).expect(201);
        saleIds.push(res.body.data.id);
      }
      // One second before and at midnight in Dhaka.
      for (const [i, createdAt] of ['2026-03-31T17:59:59Z', '2026-03-31T18:00:00Z'].entries()) {
        await t.prisma.posSale.update({
          where: { id: saleIds[i + 1] },
          data: { createdAt: new Date(createdAt) },
        });
      }
      manager = await hire(t, owner, a.tenantId, 'Manager', [sylhet.branchId]);
    });

    it('starts days and months at midnight where the business is', async () => {
      const days = await sales({ ...MARCH, groupBy: 'day' });
      expect(days.timezone).toBe('Asia/Dhaka');
      expect(days.rows.map((r) => [r.key, r.revenue])).toEqual([
        ['2026-03-31', '50.00'],
        ['2026-04-01', '100.00'],
      ]);
      expect(days.totals[0]).toMatchObject({ saleCount: 2, revenue: '150.00' });
      const months = await sales({ ...MARCH, groupBy: 'month' });
      expect(months.rows.map((r) => r.key)).toEqual(['2026-03', '2026-04']);
      const first = await sales({ from: MARCH.from, to: MARCH.from });
      expect(first.totals[0].revenue).toBe('50.00');
    });

    it('splits the same totals by branch, channel and product', async () => {
      const { totals } = await sales();
      const add = (rows: { [k: string]: unknown }[], field: string) =>
        rows.reduce((sum, r) => sum + Number(r[field]), 0);
      for (const groupBy of ['day', 'month', 'branch', 'channel']) {
        const split = await sales({ groupBy });
        expect(split.totals).toEqual(totals);
        for (const field of ['saleCount', 'quantity', 'revenue', 'cost', 'profit', 'tax']) {
          expect(add(split.rows as never, field)).toBeCloseTo(add(totals as never, field), 4);
        }
      }
      const channels = await sales({ groupBy: 'channel' });
      expect(channels.rows.find((r) => r.key === 'POS')).toMatchObject({
        gross: '150.00',
        discounts: '10.00',
        revenue: '140.00',
        uncostedQuantity: 3,
      });
      const products = await data('products');
      expect(products[0]).toMatchObject({ sku: 'PLAIN', quantity: 3, revenue: '140.00' });
      const [total] = totals;
      expect(add(products, 'revenue')).toBeCloseTo(
        Number(total.revenue) - Number(total.deliveryFees) + Number(total.refunds),
        4,
      );
      expect(add(products, 'cost')).toBeCloseTo(Number(total.cost), 4);
      const lowest = await data('products', { ...NOW, sortBy: 'quantity', sortOrder: 'asc' });
      expect(lowest.map((r: { sku: string }) => r.sku)).toEqual(['TAXED', 'PLAIN']);
    });

    it('takes the cost from the same goods as the stock ledger', async () => {
      const [ledger] = await t.prisma.$queryRaw<{ cost: string }[]>`
        SELECT (-sum(m.quantity * v.cost_price))::text AS cost
        FROM inventory_movements m JOIN product_variants v ON v.id = m.variant_id
        WHERE m.tenant_id = ${a.tenantId}::uuid
          AND m.type IN ('SALE', 'RESERVATION_CONSUMED', 'RETURN')`;
      const { totals } = await sales({ from: '2026-01-01', groupBy: 'month' });
      expect(Number(totals[0].cost)).toBe(Number(ledger.cost));
      expect(Number(ledger.cost)).toBeGreaterThan(0);
    });

    it('lists customers and the money that moved', async () => {
      expect(await data('customers')).toEqual([
        expect.objectContaining({
          name: 'Rahim Uddin',
          orderCount: 2,
          revenue: (await online()).revenue,
          lastOrderAt: expect.any(String),
        }),
      ]);
      const payments = await data('payments');
      expect(payments.rows).toMatchObject([
        { channel: 'POS', method: 'CASH', paymentCount: 3, received: '290.00', net: '290.00' },
        {
          channel: 'ONLINE',
          method: 'CASH_ON_DELIVERY',
          received: '580.00',
          refundCount: 2,
          refunded: '520.00',
          net: '60.00',
        },
      ]);
      expect(payments.totals).toEqual([
        {
          currency: 'BDT',
          paymentCount: 5,
          received: '870.00',
          refundCount: 2,
          refunded: '520.00',
          net: '350.00',
        },
      ]);
    });

    it('shows managers only their branches, and nothing to other businesses', async () => {
      const own = await sales({ groupBy: 'branch' }, manager);
      expect(own.rows.map((r) => r.label)).toEqual(['Sylhet']);
      expect(own.totals[0].revenue).toBe('140.00');
      expect((await data('payments', NOW, manager)).totals[0].received).toBe('290.00');
      expect(await data('customers', NOW, manager)).toEqual([]);
      expect((await data('stock-value', {}, manager)).byWarehouse).toHaveLength(1);
      expect(
        (await data('stock-movements', NOW, manager)).map((r: { sku: string }) => r.sku),
      ).toEqual(['PLAIN']);
      for (const path of ['products', 'customers', 'payments', 'stock-value', 'stock-movements']) {
        const query = path === 'stock-value' ? {} : NOW;
        await report(path, { ...query, warehouseId: a.warehouseId }, manager).expect(403);
        await report(path, { ...query, warehouseId: a.warehouseId }, ownerB).expect(404);
      }
      expect(await sales({}, ownerB)).toMatchObject({ totals: [], rows: [] });
      expect(await data('stock-movements', NOW, ownerB)).toEqual([]);

      const cashier = await hire(t, owner, a.tenantId, 'Cashier', [sylhet.branchId]);
      const accountant = await hire(t, owner, a.tenantId, 'Accountant');
      await report('payments', NOW, cashier).expect(403);
      await report('payments', NOW, accountant).expect(200);
      await report('customers', NOW, accountant).expect(403);
    });

    it('values the stock and explains how it changed', async () => {
      await staff('post', '/inventory/transfers', {
        sourceWarehouseId: a.warehouseId,
        destinationWarehouseId: sylhet.warehouseId,
        dispatch: true,
        items: [{ variantId: taxed, quantity: 5 }],
      }).expect(201);
      const balances = await t.prisma.inventoryBalance.findMany({
        where: { tenantId: a.tenantId },
      });
      const onHand = (id: string) =>
        balances.filter((x) => x.variantId === id).reduce((sum, x) => sum + x.onHand, 0);
      const units = [onHand(taxed), onHand(plain)];
      // 100 − 3 × 2 sold + 1 + 1 + 2 returned − 5 on the way; 100 − 6 sold.
      expect(units).toEqual([93, 94]);

      const value = await data('stock-value', {});
      expect(value.totals).toEqual([
        {
          currency: 'BDT',
          units: 187,
          cost: '5580.00',
          retail: '14000.00',
          uncostedUnits: 94,
        },
      ]);
      expect(value.byWarehouse).toHaveLength(2);
      expect(value.inTransit).toMatchObject([{ units: 5, cost: '300.00' }]);
      expect(await data('stock-value/products', {})).toMatchObject([
        { sku: 'TAXED', units: 93, unitCost: '60', cost: '5580.00' },
        { sku: 'PLAIN', units: 94, unitCost: '0', cost: '0.00' },
      ]);

      expect(await data('stock-movements')).toMatchObject([
        { sku: 'PLAIN', opening: 0, sold: -6, returned: 0, adjusted: 100, closing: 94 },
        {
          sku: 'TAXED',
          opening: 0,
          received: 0,
          sold: -6,
          returned: 4,
          adjusted: 100,
          transferred: -5,
          closing: 93,
        },
      ]);
      expect(await data('stock-movements', { from: dhakaDay(2), to: dhakaDay(3) })).toEqual([]);
    });

    it('downloads the whole report and records who took it', async () => {
      const csv = await report('products', { ...NOW, format: 'csv', pageSize: 1 }).expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.headers['content-disposition']).toContain(`products-${NOW.from}-${NOW.to}.csv`);
      const lines = csv.text.trim().split('\r\n');
      expect(lines[0]).toContain('SKU,Product,Currency');
      expect(lines[1]).toBe(`PLAIN,"'=Plain, ""mug"" - Default",BDT,3,140.00,0.00,140.00`);
      expect(lines).toHaveLength(3);
      for (const path of ['customers', 'payments', 'stock-movements', 'stock-value/products']) {
        const query = path.startsWith('stock-value') ? {} : NOW;
        const file = await report(path, { ...query, format: 'csv' }).expect(200);
        expect(file.text.trim().split('\r\n').length).toBeGreaterThan(1);
      }
      const byDay = await report('sales', { ...NOW, groupBy: 'day', format: 'csv' }).expect(200);
      expect(byDay.text).toContain('Day,Currency,Sales');
      const logs = await t.prisma.auditLog.findMany({
        where: { tenantId: a.tenantId, action: 'report.exported' },
      });
      expect(logs).toHaveLength(6);
      expect(logs.every((l) => l.actorId === owner.userId)).toBe(true);
    });

    it('takes back counter sales on the day the goods come back', async () => {
      const pos = async () => (await sales({ channel: 'POS' })).totals[0];
      const before = await pos();
      const till = { warehouseId: a.warehouseId, name: 'Till 2', code: 'D1' };
      const terminal = await staff('post', '/pos/terminals', till).expect(201);
      // The owner still has the drawer in Sylhet open, so a manager opens this one.
      const other = await hire(t, owner, a.tenantId, 'Admin');
      const drawer = await staff(
        'post',
        '/pos/sessions',
        { terminalId: terminal.body.data.id, openingCash: '0' },
        other,
      ).expect(201);
      const sessionId = drawer.body.data.id;
      const sold = await staff(
        'post',
        `/pos/sessions/${sessionId}/sales`,
        {
          expectedTotal: '230',
          items: [{ variantId: taxed, quantity: 2 }],
          payments: [{ method: 'CASH', amount: '230' }],
        },
        other,
      ).expect(201);
      const money = await data('payments');
      await staff('post', `/pos/sales/${sold.body.data.id}/returns`, {
        sessionId,
        expectedTotal: '230',
        reason: 'DAMAGED',
        refundMethod: 'CASH',
        items: [{ variantId: taxed, restock: 1, discard: 1 }],
      }).expect(201);

      // Only the damaged one is a loss.
      const after = await pos();
      expect(after).toMatchObject({
        saleCount: before.saleCount + 1,
        quantity: before.quantity,
        returns: '200.00',
        revenue: before.revenue,
        tax: before.tax,
      });
      expect(Number(after.cost) - Number(before.cost)).toBe(60);
      const paid = await data('payments');
      expect(Number(paid.totals[0].refunded) - Number(money.totals[0].refunded)).toBe(230);
      expect(paid.rows[0]).toMatchObject({ channel: 'POS', method: 'CASH', refundCount: 1 });
      const split = await sales({ groupBy: 'branch' });
      expect(split.rows.reduce((sum, r) => sum + Number(r.returns), 0)).toBe(
        Number(split.totals[0].returns),
      );
    });

    it('refuses periods and time zones it cannot use', async () => {
      const bad = [
        { from: '2026-04-02', to: '2026-04-01' },
        { from: '2026-02-30', to: '2026-04-01' },
        { from: '2026-04-01T00:00:00Z', to: '2026-04-02' },
        { from: '2020-01-01', to: '2026-01-01' },
        { to: '2026-04-01' },
      ];
      for (const query of bad) await report('payments', query).expect(400);
      const long = { from: '2024-01-01', to: '2026-01-01' };
      await report('sales', { ...long, groupBy: 'day' }).expect(400);
      await report('sales', { ...long, groupBy: 'month' }).expect(200);
      await report('sales', { ...NOW, groupBy: 'week' }).expect(400);

      await t.prisma.tenant.update({ where: { id: a.tenantId }, data: { timezone: 'Dhaka' } });
      await report('payments').expect(409);
      await t.prisma.tenant.update({ where: { id: a.tenantId }, data: { timezone: 'Asia/Dhaka' } });
    });
  });
});
