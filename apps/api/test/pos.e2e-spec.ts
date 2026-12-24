import { randomUUID } from 'node:crypto';
import { InvitationsService } from '../src/modules/tenants/invitations.service';
import {
  adjust,
  auth,
  createProduct,
  createTenant,
  createTestApp,
  hire as hireAs,
  key,
  register,
  type Session,
  type TestContext,
} from './utils';

/** Phase 4 acceptance: concurrent sales cannot cause overselling or inconsistent stock. */
describe('POS (e2e)', () => {
  let t: TestContext;
  let owner: Session;
  let cashier: Session;
  let cashier2: Session;
  let tenant: Awaited<ReturnType<typeof createTenant>>;
  let terminals: string[];
  let otherWarehouseId: string;

  const get = (path: string, query: object = {}, as = owner) =>
    t.http().get(`/api/v1${path}`).query(query).set(auth(as, tenant.tenantId));
  const post = (path: string, body: object = {}, as = owner, idempotencyKey = key()) =>
    t
      .http()
      .post(`/api/v1${path}`)
      .set(auth(as, tenant.tenantId))
      .set('idempotency-key', idempotencyKey)
      .send(body);
  const patch = (path: string, body: object, as = owner) =>
    t.http().patch(`/api/v1${path}`).set(auth(as, tenant.tenantId)).send(body);

  const onHand = async (variantId: string) =>
    (await get('/inventory/balances', { warehouseId: tenant.warehouseId, variantId }).expect(200))
      .body.data[0]?.onHand ?? 0;

  async function product(sku: string, stock: number, extra: Record<string, unknown> = {}) {
    const { variantId } = await createProduct(t, owner, tenant.tenantId, sku, extra);
    if (stock > 0) {
      await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, stock).expect(201);
    }
    return variantId;
  }

  async function hire(label: string): Promise<Session> {
    const roles = await get('/roles').expect(200);
    const roleId = roles.body.data.find((r: { name: string }) => r.name === 'Cashier').id;
    const employee = await register(t, label);
    const inv = await post('/invitations', {
      email: employee.email,
      roleIds: [roleId],
      branchIds: [tenant.branchId],
    }).expect(201);
    const issued = await t.app.get(InvitationsService).issueToken(inv.body.data.id);
    await t
      .http()
      .post('/api/v1/invitations/accept')
      .set(auth(employee))
      .send({ token: issued!.token })
      .expect(200);
    return employee;
  }

  async function terminal(code: string, warehouseId = tenant.warehouseId): Promise<string> {
    const res = await post('/pos/terminals', { warehouseId, name: `Till ${code}`, code });
    expect(res.status).toBe(201);
    return res.body.data.id;
  }

  async function open(as: Session, terminalId: string, openingCash = '0'): Promise<string> {
    const res = await post('/pos/sessions', { terminalId, openingCash }, as).expect(201);
    return res.body.data.id;
  }

  const cash = (amount: string) => [{ method: 'CASH', amount }];
  const sale = (variantId: string, quantity: number, total: string) => ({
    expectedTotal: total,
    items: [{ variantId, quantity }],
    payments: cash(total),
  });
  /** Closes with whatever the drawer should hold. */
  async function closeExact(as: Session, id: string) {
    const { body } = await get(`/pos/sessions/${id}`, {}, as).expect(200);
    return post(`/pos/sessions/${id}/close`, { countedCash: body.data.cash.expected }, as).expect(
      200,
    );
  }

  beforeAll(async () => {
    t = await createTestApp();
    owner = await register(t, 'posowner');
    tenant = await createTenant(t, owner, 'POS Shop');
    cashier = await hire('cashierone');
    cashier2 = await hire('cashiertwo');
    terminals = [await terminal('T1'), await terminal('T2')];
    const branch = await post('/branches', { name: 'Sylhet', code: 'SYL' }).expect(201);
    const wh = await post('/warehouses', {
      branchId: branch.body.data.id,
      name: 'Sylhet Store',
      code: 'SYL-WH',
    }).expect(201);
    otherWarehouseId = wh.body.data.id;
  });
  afterAll(() => t.app.close());

  it('lets only managers set up terminals', async () => {
    const body = { warehouseId: tenant.warehouseId, name: 'X', code: 'X1' };
    await post('/pos/terminals', body, cashier).expect(403);
    await post('/pos/terminals', { ...body, code: 't1' }).expect(409);
    await patch(`/pos/terminals/${terminals[0]}`, { name: null }).expect(400);
    await patch(`/pos/terminals/${terminals[0]}`, { code: 'NEW' }).expect(400);
    const list = await get('/pos/terminals', {}, cashier).expect(200);
    expect(list.body.data.map((x: { code: string }) => x.code)).toEqual(['T1', 'T2']);
  });

  it('finds sellable products by barcode, SKU or name', async () => {
    const variantId = await product('SCAN-1', 7, {
      name: 'Miniket Rice',
      taxRate: '5',
      variants: [{ sku: 'SCAN-1', name: '5 kg', price: '450.50', barcode: '8901234567890' }],
    });
    await product('SCAN-2', 0, { name: 'Miniket Draft', status: 'DRAFT' });
    const find = async (query: object) =>
      (await get('/pos/products', { warehouseId: tenant.warehouseId, ...query }, cashier)).body
        .data;

    const [scanned] = await find({ code: '8901234567890' });
    expect(scanned).toEqual({
      variantId,
      sku: 'SCAN-1',
      barcode: '8901234567890',
      productName: 'Miniket Rice',
      variantName: '5 kg',
      price: '450.5',
      currency: 'BDT',
      taxRate: '5',
      available: 7,
    });
    expect(await find({ code: 'scan-1' })).toHaveLength(1);
    expect(await find({ code: '890123' })).toHaveLength(0);
    // Not a placeholder for any character, which would also find SCAN-1.
    expect(await find({ code: 'SCAN_1' })).toHaveLength(0);
    expect(await find({ search: 'miniket' })).toHaveLength(1);
    expect(await find({ search: 'can-1' })).toHaveLength(1);
    for (const search of ['can-1', '8901234567890', 'miniket rice']) {
      const listed = await get('/products', { search }).expect(200);
      expect(listed.body.data.map((p: { name: string }) => p.name)).toEqual(['Miniket Rice']);
    }
    expect(await find({ variantIds: variantId })).toEqual([scanned]);
    expect(await find({ variantIds: randomUUID() })).toHaveLength(0);
    await get(
      '/pos/products',
      { warehouseId: tenant.warehouseId, variantIds: 'not-a-uuid' },
      cashier,
    ).expect(400);
    await get('/pos/products', { warehouseId: otherWarehouseId }, cashier).expect(403);
  });

  it('allows one open session per terminal and per cashier, even concurrently', async () => {
    const opens = await Promise.all([
      post('/pos/sessions', { terminalId: terminals[0], openingCash: '0' }, cashier),
      post('/pos/sessions', { terminalId: terminals[1], openingCash: '0' }, cashier),
      post('/pos/sessions', { terminalId: terminals[0], openingCash: '0' }, cashier),
    ]);
    expect(opens.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const opened = opens.find((r) => r.status === 201)!.body.data;

    await post(
      '/pos/sessions',
      { terminalId: opened.terminalId, openingCash: '0' },
      cashier2,
    ).expect(409);
    await patch(`/pos/terminals/${opened.terminalId}`, { isActive: false }).expect(409);
    const current = await get('/pos/sessions/current', {}, cashier).expect(200);
    expect(current.body.data.id).toBe(opened.id);
    await closeExact(cashier, opened.id);
    expect((await get('/pos/sessions/current', {}, cashier)).body.data).toBeNull();
  });

  it('refuses sessions on inactive terminals and in other branches', async () => {
    const inactive = await terminal('OFF');
    await patch(`/pos/terminals/${inactive}`, { isActive: false }).expect(200);
    await post('/pos/sessions', { terminalId: inactive, openingCash: '0' }, cashier).expect(400);
    const remote = await terminal('SYL-1', otherWarehouseId);
    await post('/pos/sessions', { terminalId: remote, openingCash: '0' }, cashier).expect(403);
  });

  it('sells, records stock and payments, and prints an unchanging receipt', async () => {
    const taxed = await product('SELL-1', 10, { taxRate: '15' });
    const plain = await product('SELL-2', 10);
    const id = await open(cashier, terminals[0], '500');
    const body = {
      expectedTotal: '330',
      items: [
        { variantId: taxed, quantity: 2 },
        { variantId: plain, quantity: 1 },
      ],
      payments: [
        { method: 'CASH', amount: '200' },
        { method: 'MOBILE', amount: '150', reference: 'BKASH-77' },
      ],
    };
    const idem = key();
    const res = await post(`/pos/sessions/${id}/sales`, body, cashier, idem).expect(201);
    expect(res.body.data).toMatchObject({
      number: 'T1-000001',
      subtotal: '300',
      discountTotal: '0',
      taxTotal: '30',
      total: '330',
      changeDue: '20',
      payments: [
        { method: 'MOBILE', amount: '150', tendered: '150', reference: 'BKASH-77' },
        { method: 'CASH', amount: '180', tendered: '200', reference: null },
      ],
    });
    expect(JSON.stringify(res.body.data)).not.toContain('unitCost');

    // A retry after a lost response must not sell twice.
    const replay = await post(`/pos/sessions/${id}/sales`, body, cashier, idem).expect(201);
    expect(replay.body.data.id).toBe(res.body.data.id);
    expect([await onHand(taxed), await onHand(plain)]).toEqual([8, 9]);

    const movements = await t.prisma.inventoryMovement.findMany({
      where: { referenceType: 'pos_sale', referenceId: res.body.data.id },
    });
    expect(movements.map((m) => [m.type, m.quantity]).sort()).toEqual([
      ['SALE', -1],
      ['SALE', -2],
    ]);

    await t.prisma.productVariant.update({
      where: { id: taxed },
      data: { price: '999', name: 'Renamed' },
    });
    const receipt = await get(`/pos/sales/${res.body.data.id}/receipt`, {}, cashier).expect(200);
    expect(receipt.body.data).toMatchObject({
      business: { name: 'POS Shop', timezone: 'Asia/Dhaka' },
      branch: { name: expect.any(String) },
      sale: { total: '330', items: [{ unitPrice: '100', variantName: 'Default' }, {}] },
    });
    // The till still shows the old price: the sale is refused instead of charging another amount.
    await post(`/pos/sessions/${id}/sales`, sale(taxed, 1, '115'), cashier).expect(409);
    await closeExact(cashier, id);
  });

  it('rejects bad payments, unknown products and unauthorized discounts without side effects', async () => {
    const variantId = await product('BAD-1', 5);
    const draft = await product('BAD-2', 0, { status: 'DRAFT' });
    const id = await open(cashier, terminals[0]);
    const path = `/pos/sessions/${id}/sales`;
    const ok = sale(variantId, 1, '100');

    await post(path, { ...ok, payments: cash('99') }, cashier).expect(400);
    await post(path, { ...ok, payments: [] }, cashier).expect(400);
    await post(path, { ...ok, payments: [{ method: 'CARD', amount: '101' }] }, cashier).expect(400);
    await post(path, { ...ok, payments: cash('100.001') }, cashier).expect(400);
    await post(path, { ...ok, items: [...ok.items, ...ok.items] }, cashier).expect(400);
    await post(path, sale(draft, 1, '100'), cashier).expect(400);
    await post(path, sale(variantId, 6, '600'), cashier).expect(409);

    const discounted = {
      expectedTotal: '90',
      items: [{ variantId, quantity: 1, discount: '10' }],
      payments: cash('90'),
    };
    await post(path, discounted, cashier).expect(403);
    // Nobody else sells in a cashier's session: other cashiers cannot see it, managers may not.
    await post(path, ok, cashier2).expect(404);
    await post(path, ok, owner).expect(403);

    expect(await onHand(variantId)).toBe(5);
    expect(await t.prisma.posSale.count({ where: { sessionId: id } })).toBe(0);
    await closeExact(cashier, id);

    const ownerSession = await open(owner, terminals[0]);
    const res = await post(`/pos/sessions/${ownerSession}/sales`, discounted).expect(201);
    expect(res.body.data).toMatchObject({ subtotal: '100', discountTotal: '10', total: '90' });
    await closeExact(owner, ownerSession);
  });

  it('sells products without stock tracking', async () => {
    const variantId = await product('SERVICE-1', 0, { trackInventory: false });
    const id = await open(cashier, terminals[0]);
    await post(`/pos/sessions/${id}/sales`, sale(variantId, 3, '300'), cashier).expect(201);
    expect(await t.prisma.inventoryMovement.count({ where: { variantId } })).toBe(0);
    await closeExact(cashier, id);
  });

  it('never oversells when terminals sell the same stock concurrently', async () => {
    const [a, b] = [await product('RACE-A', 10), await product('RACE-B', 10)];
    const sessions = [await open(cashier, terminals[0]), await open(cashier2, terminals[1])];
    // Opposite line orders would deadlock if stock rows were locked in request order.
    const results = await Promise.all(
      Array.from({ length: 24 }, (_, i) =>
        post(
          `/pos/sessions/${sessions[i % 2]}/sales`,
          {
            expectedTotal: '200',
            items: (i % 2 ? [a, b] : [b, a]).map((variantId) => ({ variantId, quantity: 1 })),
            payments: cash('200'),
          },
          i % 2 ? cashier2 : cashier,
        ),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(10);
    const failed = results.filter((r) => r.status !== 201);
    expect(failed.map((r) => r.body.error.code)).toEqual(Array(14).fill('INSUFFICIENT_STOCK'));

    expect([await onHand(a), await onHand(b)]).toEqual([0, 0]);
    for (const variantId of [a, b]) {
      const sum = await t.prisma.inventoryMovement.aggregate({
        where: { variantId },
        _sum: { quantity: true },
      });
      expect(sum._sum.quantity).toBe(0);
    }
    const numbers = results.filter((r) => r.status === 201).map((r) => r.body.data.number);
    expect(new Set(numbers).size).toBe(10);
    await closeExact(cashier, sessions[0]);
    await closeExact(cashier2, sessions[1]);
  });

  it('reconciles the drawer when the register closes', async () => {
    const variantId = await product('CASH-1', 10);
    const id = await open(cashier, terminals[0], '1000');
    await post(
      `/pos/sessions/${id}/sales`,
      { ...sale(variantId, 1, '100'), payments: cash('500') },
      cashier,
    ).expect(201);
    await post(
      `/pos/sessions/${id}/sales`,
      { ...sale(variantId, 2, '200'), payments: [{ method: 'CARD', amount: '200' }] },
      cashier,
    ).expect(201);

    const move = (type: string, amount: string, as = cashier) =>
      post(`/pos/sessions/${id}/cash-movements`, { type, amount, reason: 'Test' }, as);
    await move('CASH_IN', '50').expect(201);
    await move('CASH_OUT', '300').expect(201);
    await move('CASH_OUT', '850.01').expect(409);
    await move('CASH_IN', '0').expect(400);
    await move('CASH_IN', '1', cashier2).expect(404);

    const idem = key();
    const body = { countedCash: '840', note: 'Short by 10' };
    const closed = await post(`/pos/sessions/${id}/close`, body, cashier, idem).expect(200);
    expect(closed.body.data).toMatchObject({
      session: {
        status: 'CLOSED',
        expectedCash: '850',
        countedCash: '840',
        cashDifference: '-10',
        closedById: cashier.userId,
      },
      sales: { saleCount: 2, total: '300' },
      payments: [
        { method: 'CASH', count: 1, amount: '100' },
        { method: 'CARD', count: 1, amount: '200' },
      ],
      cash: { opening: '1000', sales: '100', cashIn: '50', cashOut: '300', expected: '850' },
    });
    await post(`/pos/sessions/${id}/close`, body, cashier, idem).expect(200);
    await post(`/pos/sessions/${id}/close`, body, cashier).expect(409);
    await move('CASH_IN', '1').expect(409);
    await post(`/pos/sessions/${id}/sales`, sale(variantId, 1, '100'), cashier).expect(409);

    // Cash records cannot be rewritten, even with direct database access.
    await expect(
      t.prisma.posPayment.updateMany({ where: { sale: { sessionId: id } }, data: { amount: '1' } }),
    ).rejects.toThrow(/append-only/);
  });

  it('counts every sale that commits before a concurrent close', async () => {
    const variantId = await product('CLOSE-1', 20);
    const id = await open(cashier, terminals[0]);
    const [closed, ...sales] = await Promise.all([
      post(`/pos/sessions/${id}/close`, { countedCash: '0' }, cashier),
      ...Array.from({ length: 6 }, () =>
        post(`/pos/sessions/${id}/sales`, sale(variantId, 1, '100'), cashier),
      ),
    ]);
    expect(closed.status).toBe(200);
    const sold = sales.filter((r) => r.status === 201).length;
    expect(sales.every((r) => [201, 409].includes(r.status))).toBe(true);
    expect(closed.body.data.session.expectedCash).toBe(String(sold * 100));
    expect(await onHand(variantId)).toBe(20 - sold);
  });

  it('lets managers see and close any session, but cashiers only their own', async () => {
    const id = await open(cashier, terminals[0], '100');
    await get(`/pos/sessions/${id}`, {}, cashier2).expect(404);
    await post(`/pos/sessions/${id}/close`, { countedCash: '0' }, cashier2).expect(404);
    const mine = await get('/pos/sessions', { pageSize: 100 }, cashier2).expect(200);
    expect(
      mine.body.data.every((s: { cashierId: string }) => s.cashierId === cashier2.userId),
    ).toBe(true);
    const spoof = await get('/pos/sessions', { cashierId: cashier.userId }, cashier2).expect(200);
    expect(spoof.body.data).toHaveLength(0);
    const sales = await get('/pos/sales', { pageSize: 100 }, cashier2).expect(200);
    expect(sales.body.data.length).toBeGreaterThan(0);
    expect(
      sales.body.data.every((s: { cashierId: string }) => s.cashierId === cashier2.userId),
    ).toBe(true);

    const res = await post(`/pos/sessions/${id}/close`, { countedCash: '100' }).expect(200);
    expect(res.body.data.session).toMatchObject({
      cashierId: cashier.userId,
      closedById: owner.userId,
      cashDifference: '0',
    });
  });

  it('reports sales, payment methods and cash differences for a period', async () => {
    const day = 24 * 60 * 60 * 1000;
    const period = (from: number, to: number) => ({
      from: new Date(Date.now() + from).toISOString(),
      to: new Date(Date.now() + to).toISOString(),
    });
    const res = await get('/reports/pos/summary', period(-day, day)).expect(200);
    const [bdt] = res.body.data.totals;
    const db = await t.prisma.posSale.aggregate({ _sum: { total: true }, _count: true });
    expect(bdt).toMatchObject({
      currency: 'BDT',
      saleCount: db._count,
      total: db._sum.total!.toFixed(),
    });
    const paid = bdt.payments.reduce((s: number, p: { amount: string }) => s + Number(p.amount), 0);
    expect(paid).toBe(Number(bdt.total));
    expect(res.body.data.closures).toHaveLength(1);

    const empty = await get('/reports/pos/summary', period(day, 2 * day)).expect(200);
    expect(empty.body.data).toEqual({ totals: [], closures: [] });
    await get('/reports/pos/summary', period(day, -day)).expect(400);
    await get('/reports/pos/summary', period(-day, day), cashier).expect(403);
  });

  describe('goods that come back', () => {
    let variantId: string;
    let saleId: string;
    let drawer: string;
    const giveBack = (total: string, restock: number, discard: number, extra: object = {}) => ({
      sessionId: drawer,
      expectedTotal: total,
      reason: 'CHANGED_MIND',
      refundMethod: 'CASH',
      items: [{ variantId, restock, discard }],
      ...extra,
    });

    beforeAll(async () => {
      variantId = await product('BACK-1', 10, { taxRate: '15' });
      const sold = await open(owner, terminals[1]);
      // 300 less 10, plus 43.50 tax: it cannot be divided into three equal amounts.
      const res = await post(`/pos/sessions/${sold}/sales`, {
        expectedTotal: '333.5',
        items: [{ variantId, quantity: 3, discount: '10' }],
        payments: [{ method: 'CARD', amount: '333.5' }],
      }).expect(201);
      saleId = res.body.data.id;
      await closeExact(owner, sold);
      drawer = await open(cashier, terminals[0], '100');
    });

    it('gives back what the customer paid, from the drawer that is open', async () => {
      const path = `/pos/sales/${saleId}/returns`;
      const cashIn = { type: 'CASH_IN', amount: '50', reason: 'Change' };
      await post(path, giveBack('111.17', 1, 0), cashier).expect(403);
      const short = await post(path, giveBack('111.17', 1, 0)).expect(409);
      expect(short.body.message).toMatch(/not enough cash/);
      await post(`/pos/sessions/${drawer}/cash-movements`, cashIn, cashier).expect(201);
      await post(path, giveBack('115', 1, 0)).expect(409);
      await post(path, giveBack('0', 0, 0)).expect(400);
      await post(path, giveBack('111.17', 1, 0, { reason: 'NOT_DELIVERED' })).expect(400);

      const before = await onHand(variantId);
      const idem = key();
      const first = await post(path, giveBack('111.17', 1, 0), owner, idem).expect(201);
      const replay = await post(path, giveBack('111.17', 1, 0), owner, idem).expect(201);
      expect(replay.body.data).toEqual(first.body.data);
      expect(first.body.data).toMatchObject({
        total: '333.5',
        items: [{ quantity: 3, returnedQuantity: 1 }],
        returns: [
          {
            number: 'T1-R-000001',
            sessionId: drawer,
            netTotal: '96.67',
            taxTotal: '14.5',
            total: '111.17',
            items: [{ variantId, restocked: 1, discarded: 0, total: '111.17' }],
          },
        ],
      });
      expect(await onHand(variantId)).toBe(before + 1);

      const { body } = await get(`/pos/sessions/${drawer}`, {}, cashier).expect(200);
      expect(body.data).toMatchObject({
        sales: { saleCount: 0 },
        returns: {
          returnCount: 1,
          total: '111.17',
          refunds: [{ method: 'CASH', count: 1, amount: '111.17' }],
        },
        cash: { opening: '100', refunds: '111.17', cashIn: '50', expected: '38.83' },
      });
    });

    it('never takes the same goods back twice, and restocks only what can be sold', async () => {
      const before = await onHand(variantId);
      const rest = giveBack('222.33', 1, 1, { refundMethod: 'CARD', refundReference: 'SLIP-1' });
      const both = await Promise.all([
        post(`/pos/sales/${saleId}/returns`, rest),
        post(`/pos/sales/${saleId}/returns`, rest),
      ]);
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await onHand(variantId)).toBe(before + 1);
      const { body } = await get(`/pos/sales/${saleId}`).expect(200);
      const back = body.data.returns.map((r: { total: string }) => Number(r.total));
      expect(back[0] + back[1]).toBeCloseTo(333.5, 4);
      await post(`/pos/sales/${saleId}/returns`, giveBack('111.17', 1, 0)).expect(409);
      // A card refund does not touch the drawer.
      const session = await get(`/pos/sessions/${drawer}`).expect(200);
      expect(session.body.data.cash.expected).toBe('38.83');
      await expect(
        t.prisma.posReturn.updateMany({ where: { saleId }, data: { note: 'x' } }),
      ).rejects.toThrow(/append-only/);
    });

    it('lets managers take back only goods of branches they may see', async () => {
      const sold = await t.prisma.posSale.findFirstOrThrow({
        where: { tenantId: tenant.tenantId, session: { cashierId: cashier2.userId } },
        include: { items: true },
      });
      const here = await hireAs(t, owner, tenant.tenantId, 'Manager', [tenant.branchId]);
      const branch = await t.prisma.warehouse.findUniqueOrThrow({
        where: { id: otherWarehouseId },
      });
      const elsewhere = await hireAs(t, owner, tenant.tenantId, 'Manager', [branch.branchId]);
      const body = {
        ...giveBack('100', 0, 1),
        refundMethod: 'MOBILE',
        items: [{ variantId: sold.items[0].variantId, restock: 0, discard: 1 }],
      };
      await get(`/pos/sales/${sold.id}`, {}, elsewhere).expect(403);
      await post(`/pos/sales/${sold.id}/returns`, body, elsewhere).expect(403);
      await post(`/pos/sales/${sold.id}/returns`, body, here).expect(201);
      await closeExact(cashier, drawer);
      await post(`/pos/sales/${sold.id}/returns`, body, here).expect(409);
    });

    it('shows returns next to the sales of a period', async () => {
      const day = 24 * 60 * 60 * 1000;
      const { body } = await get('/reports/pos/summary', {
        from: new Date(Date.now() - day).toISOString(),
        to: new Date(Date.now() + day).toISOString(),
      }).expect(200);
      expect(body.data.totals[0].returns).toEqual({
        returnCount: 3,
        total: '433.5',
        refunds: [
          { method: 'CASH', count: 1, amount: '111.17' },
          { method: 'CARD', count: 1, amount: '222.33' },
          { method: 'MOBILE', count: 1, amount: '100' },
        ],
      });
    });
  });

  it('hides POS data from other tenants', async () => {
    const other = await register(t, 'posrival');
    const rival = await createTenant(t, other, 'Rival Shop');
    const session = await t.prisma.posSession.findFirstOrThrow({});
    const posSale = await t.prisma.posSale.findFirstOrThrow({});
    const as = auth(other, rival.tenantId);
    for (const path of [
      `/pos/sessions/${session.id}`,
      `/pos/sales/${posSale.id}`,
      `/pos/sales/${posSale.id}/receipt`,
    ]) {
      await t.http().get(`/api/v1${path}`).set(as).expect(404);
    }
    await t
      .http()
      .post('/api/v1/pos/sessions')
      .set(as)
      .set('idempotency-key', key())
      .send({ terminalId: terminals[0], openingCash: '0' })
      .expect(404);
    await t
      .http()
      .post(`/api/v1/pos/sales/${posSale.id}/returns`)
      .set(as)
      .set('idempotency-key', key())
      .send({
        sessionId: session.id,
        expectedTotal: '100',
        reason: 'OTHER',
        refundMethod: 'CASH',
        items: [{ variantId: randomUUID(), restock: 1, discard: 0 }],
      })
      .expect(404);
    const list = await t.http().get('/api/v1/pos/sales').set(as).expect(200);
    expect(list.body.data).toEqual([]);
  });
});
