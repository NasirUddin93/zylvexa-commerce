import { InvitationsService } from '../src/modules/tenants/invitations.service';
import {
  adjust,
  auth,
  createProduct,
  createTenant,
  createTestApp,
  key,
  register,
  type Session,
  type TestContext,
} from './utils';

/**
 * Phase 3 acceptance: receiving a purchase increases the correct warehouse's inventory and
 * creates traceable movements.
 */
describe('Purchasing (e2e)', () => {
  let t: TestContext;
  let owner: Session;
  let tenant: Awaited<ReturnType<typeof createTenant>>;
  let otherBranchWarehouseId: string;
  let supplierId: string;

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

  const onHand = async (variantId: string, warehouseId = tenant.warehouseId) =>
    (await get('/inventory/balances', { warehouseId, variantId }).expect(200)).body.data[0]
      ?.onHand ?? 0;

  const product = async (sku: string) =>
    (await createProduct(t, owner, tenant.tenantId, sku)).variantId;

  async function approvedOrder(items: object[], warehouseId = tenant.warehouseId) {
    const res = await post('/purchase-orders', { supplierId, warehouseId, items }).expect(201);
    const id: string = res.body.data.id;
    await post(`/purchase-orders/${id}/submit`).expect(200);
    await post(`/purchase-orders/${id}/approve`).expect(200);
    return id;
  }

  async function hire(roleName: string): Promise<Session> {
    const roles = await get('/roles').expect(200);
    const roleId = roles.body.data.find((r: { name: string }) => r.name === roleName).id;
    const employee = await register(t, roleName.replace(/\s/g, '').toLowerCase());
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

  beforeAll(async () => {
    t = await createTestApp();
    owner = await register(t, 'buyer');
    tenant = await createTenant(t, owner, 'Purchasing Co');
    const branch = await post('/branches', { name: 'Sylhet', code: 'SYL' }).expect(201);
    const wh = await post('/warehouses', {
      branchId: branch.body.data.id,
      name: 'Sylhet Store',
      code: 'SYL-WH',
    }).expect(201);
    otherBranchWarehouseId = wh.body.data.id;
    supplierId = (await post('/suppliers', { name: 'Dhaka Traders' }).expect(201)).body.data.id;
  });
  afterAll(() => t.app.close());

  it('manages suppliers and blocks orders to inactive ones', async () => {
    const s = await post('/suppliers', { name: ' Old Supplier ', email: 'a@b.test' }).expect(201);
    expect(s.body.data).toMatchObject({ name: 'Old Supplier', isActive: true });
    await post('/suppliers', { name: 'Old Supplier' }).expect(409);
    await patch(`/suppliers/${s.body.data.id}`, { name: null }).expect(400);
    await patch(`/suppliers/${s.body.data.id}`, { isActive: false, email: null }).expect(200);

    const active = await get('/suppliers', { isActive: 'true' }).expect(200);
    expect(active.body.data.map((x: { name: string }) => x.name)).toEqual(['Dhaka Traders']);

    const variantId = await product('SUP-1');
    await post('/purchase-orders', {
      supplierId: s.body.data.id,
      warehouseId: tenant.warehouseId,
      items: [{ variantId, quantity: 1, unitCost: '1' }],
    }).expect(400);
  });

  it('calculates totals on the server and only allows editing drafts', async () => {
    const [v1, v2] = [await product('AMT-1'), await product('AMT-2')];
    const res = await post('/purchase-orders', {
      supplierId,
      warehouseId: tenant.warehouseId,
      expectedOn: '2026-12-31',
      items: [
        { variantId: v1, quantity: 3, unitCost: '10.3333', taxRate: '15' },
        { variantId: v2, quantity: 2, unitCost: '50' },
      ],
    }).expect(201);
    expect(res.body.data).toMatchObject({
      number: expect.stringMatching(/^PO-\d{6}$/),
      status: 'DRAFT',
      currency: 'BDT',
      subtotal: '131',
      taxTotal: '4.65',
      total: '135.65',
      expectedOn: '2026-12-31',
    });
    const id = res.body.data.id;

    const line = { variantId: v1, quantity: 1, unitCost: '5' };
    await patch(`/purchase-orders/${id}`, { items: [line, line] }).expect(400);
    await patch(`/purchase-orders/${id}`, { items: null }).expect(400);
    const edited = await patch(`/purchase-orders/${id}`, {
      items: [line],
      expectedOn: null,
    }).expect(200);
    expect(edited.body.data).toMatchObject({ total: '5', expectedOn: null });
    expect(edited.body.data.items).toHaveLength(1);

    await post(`/purchase-orders/${id}/submit`).expect(200);
    await patch(`/purchase-orders/${id}`, { note: 'late' }).expect(409);
    const rejected = await post(`/purchase-orders/${id}/reject`, { reason: 'price' }).expect(200);
    expect(rejected.body.data).toMatchObject({ status: 'DRAFT', submittedAt: null });
    await post(`/purchase-orders/${id}/cancel`).expect(200);
    await post(`/purchase-orders/${id}/submit`).expect(409);
  });

  it('receives in parts into the right warehouse with traceable movements', async () => {
    const [v1, v2] = [await product('RCV-1'), await product('RCV-2')];
    const id = await approvedOrder(
      [
        { variantId: v1, quantity: 10, unitCost: '20', taxRate: '10' },
        { variantId: v2, quantity: 4, unitCost: '5' },
      ],
      otherBranchWarehouseId,
    );

    const first = await post(`/purchase-orders/${id}/receipts`, {
      supplierReference: 'DN-77',
      items: [{ variantId: v1, quantity: 6 }],
    }).expect(201);
    expect(first.body.data).toMatchObject({
      number: expect.stringMatching(/^GRN-\d{6}$/),
      warehouseId: otherBranchWarehouseId,
      subtotal: '120',
      taxTotal: '12',
      total: '132',
    });
    expect((await get(`/purchase-orders/${id}`)).body.data.status).toBe('PARTIALLY_RECEIVED');
    expect(await onHand(v1, otherBranchWarehouseId)).toBe(6);
    expect(await onHand(v1)).toBe(0);
    await post(`/purchase-orders/${id}/cancel`).expect(409);

    // More than is still on order: nothing is saved, including the valid line.
    await post(`/purchase-orders/${id}/receipts`, {
      items: [
        { variantId: v2, quantity: 4 },
        { variantId: v1, quantity: 5 },
      ],
    }).expect(400);
    expect(await onHand(v2, otherBranchWarehouseId)).toBe(0);

    await post(`/purchase-orders/${id}/receipts`, {
      items: [
        { variantId: v1, quantity: 4 },
        { variantId: v2, quantity: 4 },
      ],
    }).expect(201);
    const done = await get(`/purchase-orders/${id}`).expect(200);
    expect(done.body.data).toMatchObject({
      status: 'RECEIVED',
      completedAt: expect.any(String),
    });
    expect(await onHand(v1, otherBranchWarehouseId)).toBe(10);
    await post(`/purchase-orders/${id}/receipts`, {
      items: [{ variantId: v1, quantity: 1 }],
    }).expect(409);

    const movements = await get('/inventory/movements', {
      referenceType: 'goods_receipt',
      referenceId: first.body.data.id,
    }).expect(200);
    expect(movements.body.data).toEqual([
      expect.objectContaining({
        type: 'RECEIPT',
        variantId: v1,
        warehouseId: otherBranchWarehouseId,
        quantity: 6,
        balanceAfter: 6,
        actorId: owner.userId,
      }),
    ]);
  });

  it('cannot receive before approval, and can close an order short', async () => {
    const variantId = await product('CLS-1');
    const items = [{ variantId, quantity: 5, unitCost: '1' }];
    const draft = await post('/purchase-orders', {
      supplierId,
      warehouseId: tenant.warehouseId,
      items,
    }).expect(201);
    const receipt = { items: [{ variantId, quantity: 2 }] };
    const early = await post(`/purchase-orders/${draft.body.data.id}/receipts`, receipt);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('INVALID_STATE_TRANSITION');

    const id = await approvedOrder(items);
    await post(`/purchase-orders/${id}/receipts`, receipt).expect(201);
    const closed = await post(`/purchase-orders/${id}/close`, { reason: 'discontinued' });
    expect(closed.body.data.status).toBe('CLOSED');
    await post(`/purchase-orders/${id}/receipts`, receipt).expect(409);
    expect(await onHand(variantId)).toBe(2);
  });

  it('duplicate and concurrent receipts cannot over-receive', async () => {
    const variantId = await product('RACE-PO');
    const id = await approvedOrder([{ variantId, quantity: 5, unitCost: '1' }]);
    const one = { items: [{ variantId, quantity: 1 }] };

    const k = key();
    const first = await post(`/purchase-orders/${id}/receipts`, one, owner, k).expect(201);
    const replay = await post(`/purchase-orders/${id}/receipts`, one, owner, k).expect(201);
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect(await onHand(variantId)).toBe(1);

    const results = await Promise.all(
      Array.from({ length: 12 }, () => post(`/purchase-orders/${id}/receipts`, one)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(4);
    expect(results.filter((r) => r.status === 409)).toHaveLength(8);
    expect(await onHand(variantId)).toBe(5);
  });

  it('returns goods to the supplier within the received and available quantity', async () => {
    const variantId = await product('RET-1');
    const id = await approvedOrder([{ variantId, quantity: 10, unitCost: '30', taxRate: '5' }]);
    const receipt = await post(`/purchase-orders/${id}/receipts`, {
      items: [{ variantId, quantity: 10 }],
    }).expect(201);
    const path = `/goods-receipts/${receipt.body.data.id}/returns`;
    const send = (quantity: number) =>
      post(path, { reason: 'DAMAGED', items: [{ variantId, quantity }] });

    const ret = await send(3).expect(201);
    expect(ret.body.data).toMatchObject({
      number: expect.stringMatching(/^SRN-\d{6}$/),
      supplierId,
      supplierName: 'Dhaka Traders',
      goodsReceiptNumber: receipt.body.data.number,
      purchaseOrderId: id,
      items: [{ sku: 'RET-1', productName: 'Product RET-1', variantName: 'Default' }],
      subtotal: '90',
      taxTotal: '4.5',
      total: '94.5',
    });
    expect(await onHand(variantId)).toBe(7);
    await send(8).expect(400);
    const listed = await get('/supplier-returns', { purchaseOrderId: id }).expect(200);
    expect(listed.body.data.map((r: { id: string }) => r.id)).toEqual([ret.body.data.id]);

    // Six units are no longer in stock, so only one of the seven can still go back.
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, -6).expect(201);
    const short = await send(2).expect(409);
    expect(short.body.error.code).toBe('INSUFFICIENT_STOCK');
    const results = await Promise.all([send(1), send(1), send(1)]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await onHand(variantId)).toBe(0);

    const after = await get(`/goods-receipts/${receipt.body.data.id}`).expect(200);
    expect(after.body.data.items[0].returnedQuantity).toBe(4);
    const movements = await get('/inventory/movements', {
      referenceType: 'supplier_return',
      referenceId: ret.body.data.id,
    }).expect(200);
    expect(movements.body.data).toEqual([
      expect.objectContaining({ type: 'PURCHASE_RETURN', quantity: -3 }),
    ]);
  });

  it('reports received value less returns per supplier and product', async () => {
    const other = await post('/suppliers', { name: 'Report Supplier' }).expect(201);
    const variantId = await product('RPT-1');
    const from = new Date(Date.now() - 60_000).toISOString();
    const to = new Date(Date.now() + 3_600_000).toISOString();
    const order = await post('/purchase-orders', {
      supplierId: other.body.data.id,
      warehouseId: tenant.warehouseId,
      items: [{ variantId, quantity: 10, unitCost: '100', taxRate: '10' }],
    }).expect(201);
    await post(`/purchase-orders/${order.body.data.id}/submit`).expect(200);
    await post(`/purchase-orders/${order.body.data.id}/approve`).expect(200);
    const receipt = await post(`/purchase-orders/${order.body.data.id}/receipts`, {
      items: [{ variantId, quantity: 8 }],
    }).expect(201);
    await post(`/goods-receipts/${receipt.body.data.id}/returns`, {
      reason: 'QUALITY',
      items: [{ variantId, quantity: 2 }],
    }).expect(201);

    const q = { from, to, supplierId: other.body.data.id };
    const row = {
      currency: 'BDT',
      receiptCount: 1,
      returnCount: 1,
      received: '880',
      returned: '220',
      net: '660',
    };
    const summary = await get('/reports/purchases/summary', q).expect(200);
    expect(summary.body.data).toEqual({
      totals: [row],
      bySupplier: [{ ...row, supplierId: other.body.data.id, supplierName: 'Report Supplier' }],
    });
    const products = await get('/reports/purchases/by-product', q).expect(200);
    expect(products.body.data).toEqual([
      expect.objectContaining({
        sku: 'RPT-1',
        receivedQuantity: 8,
        returnedQuantity: 2,
        netQuantity: 6,
        netCost: '600',
      }),
    ]);

    await get('/reports/purchases/summary', { from: to, to: from }).expect(400);
    await get('/reports/purchases/summary', { from: '2026-12-01', to }).expect(400);
  });

  it('enforces permissions and branch access', async () => {
    const variantId = await product('RBAC-1');
    const items = [{ variantId, quantity: 1, unitCost: '1' }];
    const stockManager = await hire('Inventory Manager');
    const cashier = await hire('Cashier');
    const accountant = await hire('Accountant');

    await get('/purchase-orders', {}, cashier).expect(403);
    await get('/purchase-orders', {}, accountant).expect(200);
    await post(
      '/purchase-orders',
      { supplierId, warehouseId: tenant.warehouseId, items },
      accountant,
    ).expect(403);

    const own = await post(
      '/purchase-orders',
      { supplierId, warehouseId: tenant.warehouseId, items },
      stockManager,
    ).expect(201);
    await post(`/purchase-orders/${own.body.data.id}/submit`, {}, stockManager).expect(200);
    await post(`/purchase-orders/${own.body.data.id}/approve`, {}, stockManager).expect(403);
    await get('/reports/purchases/summary', {}, stockManager).expect(403);

    const elsewhere = await approvedOrder(items, otherBranchWarehouseId);
    await get(`/purchase-orders/${elsewhere}`, {}, stockManager).expect(403);
    await post(
      `/purchase-orders/${elsewhere}/receipts`,
      { items: [{ variantId, quantity: 1 }] },
      stockManager,
    ).expect(403);
    const visible = await get('/purchase-orders', { pageSize: 100 }, stockManager).expect(200);
    expect(
      visible.body.data.every((o: { warehouseId: string }) => o.warehouseId === tenant.warehouseId),
    ).toBe(true);
    await patch(
      `/purchase-orders/${own.body.data.id}`,
      { warehouseId: otherBranchWarehouseId },
      stockManager,
    ).expect(409);
  });

  it('isolates tenants', async () => {
    const outsider = await register(t, 'outsider');
    const b = await createTenant(t, outsider, 'Other Buyer');
    const headers = { ...auth(outsider, b.tenantId), 'idempotency-key': key() };
    const variantId = await product('ISO-1');
    const id = await approvedOrder([{ variantId, quantity: 2, unitCost: '1' }]);
    const receipt = await post(`/purchase-orders/${id}/receipts`, {
      items: [{ variantId, quantity: 1 }],
    }).expect(201);

    for (const path of [
      `/suppliers/${supplierId}`,
      `/purchase-orders/${id}`,
      `/goods-receipts/${receipt.body.data.id}`,
    ]) {
      await t.http().get(`/api/v1${path}`).set(headers).expect(404);
    }
    await t
      .http()
      .post(`/api/v1/purchase-orders/${id}/receipts`)
      .set(headers)
      .send({ items: [{ variantId, quantity: 1 }] })
      .expect(404);
    await t
      .http()
      .post(`/api/v1/goods-receipts/${receipt.body.data.id}/returns`)
      .set({ ...headers, 'idempotency-key': key() })
      .send({ reason: 'OTHER', items: [{ variantId, quantity: 1 }] })
      .expect(404);

    // Own warehouse and product, but another tenant's supplier.
    const own = await createProduct(t, outsider, b.tenantId, 'ISO-B');
    await t
      .http()
      .post('/api/v1/purchase-orders')
      .set({ ...headers, 'idempotency-key': key() })
      .send({
        supplierId,
        warehouseId: b.warehouseId,
        items: [{ variantId: own.variantId, quantity: 1, unitCost: '1' }],
      })
      .expect(404);
    const list = await t.http().get('/api/v1/purchase-orders').set(headers).expect(200);
    expect(list.body.data).toEqual([]);
  });
});
