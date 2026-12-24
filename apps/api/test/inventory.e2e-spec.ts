import { ReservationsService } from '../src/modules/inventory/reservations.service';
import {
  adjust,
  auth,
  createProduct,
  createTenant,
  createTestApp,
  hire,
  key,
  register,
  type Session,
  type TestContext,
} from './utils';

/** Phase 2 acceptance: stock changes are transactionally consistent and auditable. */
describe('Inventory ledger (e2e)', () => {
  let t: TestContext;
  let owner: Session;
  let tenant: Awaited<ReturnType<typeof createTenant>>;
  let destWarehouseId: string;

  const balance = async (warehouseId: string, variantId: string) => {
    const res = await t
      .http()
      .get('/api/v1/inventory/balances')
      .query({ warehouseId, variantId })
      .set(auth(owner, tenant.tenantId))
      .expect(200);
    return res.body.data[0] ?? { onHand: 0, reserved: 0, available: 0 };
  };

  /** Invariant: the balance projection always equals the sum of its ledger movements. */
  const expectLedgerConsistent = async (warehouseId: string, variantId: string) => {
    const sum = await t.prisma.inventoryMovement.aggregate({
      where: { tenantId: tenant.tenantId, warehouseId, variantId },
      _sum: { quantity: true },
    });
    expect((await balance(warehouseId, variantId)).onHand).toBe(sum._sum.quantity ?? 0);
  };

  beforeAll(async () => {
    t = await createTestApp();
    owner = await register(t, 'inv-owner');
    tenant = await createTenant(t, owner, 'Inventory Co');
    const wh = await t
      .http()
      .post('/api/v1/warehouses')
      .set(auth(owner, tenant.tenantId))
      .send({ branchId: tenant.branchId, name: 'Back Store', code: 'BACK' })
      .expect(201);
    destWarehouseId = wh.body.data.id;
  });
  afterAll(() => t.app.close());

  it('adjusts stock with a ledger entry and rejects negative stock', async () => {
    const { variantId } = await createProduct(t, owner, tenant.tenantId, 'ADJ-1');
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, 10).expect(201);
    const short = await adjust(
      t,
      owner,
      tenant.tenantId,
      tenant.warehouseId,
      variantId,
      -11,
    ).expect(409);
    expect(short.body.error).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      details: [{ available: 10, requested: 11 }],
    });
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, -4).expect(201);
    expect(await balance(tenant.warehouseId, variantId)).toMatchObject({ onHand: 6, available: 6 });

    const movements = await t
      .http()
      .get('/api/v1/inventory/movements')
      .query({ variantId })
      .set(auth(owner, tenant.tenantId))
      .expect(200);
    expect(
      movements.body.data.map((m: { quantity: number; balanceAfter: number }) => [
        m.quantity,
        m.balanceAfter,
      ]),
    ).toEqual([
      [-4, 6],
      [10, 10],
    ]);
    await expectLedgerConsistent(tenant.warehouseId, variantId);
  });

  it('concurrent deductions cannot oversell', async () => {
    const { variantId } = await createProduct(t, owner, tenant.tenantId, 'RACE-1');
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, 10).expect(201);

    const results = await Promise.all(
      Array.from({ length: 25 }, () =>
        adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, -1),
      ),
    );
    const ok = results.filter((r) => r.status === 201).length;
    const rejected = results.filter(
      (r) => r.status === 409 && r.body.error.code === 'INSUFFICIENT_STOCK',
    ).length;
    expect(ok).toBe(10);
    expect(rejected).toBe(15);
    expect(await balance(tenant.warehouseId, variantId)).toMatchObject({ onHand: 0 });
    await expectLedgerConsistent(tenant.warehouseId, variantId);
  });

  it('idempotency keys replay results and reject a changed payload', async () => {
    const { variantId } = await createProduct(t, owner, tenant.tenantId, 'IDEM-1');
    const k = key();
    const body = {
      warehouseId: tenant.warehouseId,
      reason: 'FOUND',
      items: [{ variantId, quantityDelta: 3 }],
    };
    const send = (b: object) =>
      t
        .http()
        .post('/api/v1/inventory/adjustments')
        .set(auth(owner, tenant.tenantId))
        .set('idempotency-key', k)
        .send(b);

    const first = await send(body).expect(201);
    const replay = await send(body).expect(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect((await balance(tenant.warehouseId, variantId)).onHand).toBe(3);

    const changed = await send({ ...body, items: [{ variantId, quantityDelta: 30 }] }).expect(422);
    expect(changed.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    const missing = await t
      .http()
      .post('/api/v1/inventory/adjustments')
      .set(auth(owner, tenant.tenantId))
      .send(body)
      .expect(400);
    expect(missing.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('transfers stock with partial receipt and compensating cancellation', async () => {
    const { variantId } = await createProduct(t, owner, tenant.tenantId, 'TRF-1');
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, 20).expect(201);

    const created = await t
      .http()
      .post('/api/v1/inventory/transfers')
      .set(auth(owner, tenant.tenantId))
      .set('idempotency-key', key())
      .send({
        sourceWarehouseId: tenant.warehouseId,
        destinationWarehouseId: destWarehouseId,
        dispatch: true,
        items: [{ variantId, quantity: 8 }],
      })
      .expect(201);
    expect(created.body.data).toMatchObject({
      status: 'IN_TRANSIT',
      number: expect.stringMatching(/^TRF-\d{6}$/),
    });
    expect((await balance(tenant.warehouseId, variantId)).onHand).toBe(12);

    const id = created.body.data.id;
    const partial = await t
      .http()
      .post(`/api/v1/inventory/transfers/${id}/receive`)
      .set(auth(owner, tenant.tenantId))
      .set('idempotency-key', key())
      .send({ items: [{ variantId, quantity: 5 }] })
      .expect(200);
    expect(partial.body.data.status).toBe('PARTIALLY_RECEIVED');
    expect((await balance(destWarehouseId, variantId)).onHand).toBe(5);

    await t
      .http()
      .post(`/api/v1/inventory/transfers/${id}/receive`)
      .set(auth(owner, tenant.tenantId))
      .set('idempotency-key', key())
      .send({ items: [{ variantId, quantity: 4 }] })
      .expect(400);

    const cancelled = await t
      .http()
      .post(`/api/v1/inventory/transfers/${id}/cancel`)
      .set(auth(owner, tenant.tenantId))
      .send({ reason: 'damaged truck' })
      .expect(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    // The 3 units still in transit return to the source.
    expect((await balance(tenant.warehouseId, variantId)).onHand).toBe(15);
    await t
      .http()
      .post(`/api/v1/inventory/transfers/${id}/cancel`)
      .set(auth(owner, tenant.tenantId))
      .send({})
      .expect(409);

    await expectLedgerConsistent(tenant.warehouseId, variantId);
    await expectLedgerConsistent(destWarehouseId, variantId);
  });

  it('names the goods and warehouses, also for staff of one of the two branches', async () => {
    const { variantId } = await createProduct(t, owner, tenant.tenantId, 'TRF-2');
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, 5).expect(201);
    const branch = await t
      .http()
      .post('/api/v1/branches')
      .set(auth(owner, tenant.tenantId))
      .send({ name: 'Far branch', code: 'FAR' })
      .expect(201);
    const far = await t
      .http()
      .post('/api/v1/warehouses')
      .set(auth(owner, tenant.tenantId))
      .send({ branchId: branch.body.data.id, name: 'Far store', code: 'FAR-WH' })
      .expect(201);
    const farId: string = far.body.data.id;
    const local = await hire(t, owner, tenant.tenantId, 'Inventory Manager', [tenant.branchId]);

    const destinations = await t
      .http()
      .get('/api/v1/inventory/transfers/destinations')
      .set(auth(local, tenant.tenantId))
      .expect(200);
    expect(destinations.body.data).toContainEqual({ id: farId, name: 'Far store' });

    const created = await t
      .http()
      .post('/api/v1/inventory/transfers')
      .set(auth(local, tenant.tenantId))
      .set('idempotency-key', key())
      .send({
        sourceWarehouseId: tenant.warehouseId,
        destinationWarehouseId: farId,
        items: [{ variantId, quantity: 2 }],
      })
      .expect(201);
    const { id, number } = created.body.data;

    const found = await t
      .http()
      .get('/api/v1/inventory/transfers')
      .query({ search: number.toLowerCase() })
      .set(auth(local, tenant.tenantId))
      .expect(200);
    expect(found.body.data).toHaveLength(1);
    expect(found.body.data[0]).toMatchObject({
      id,
      status: 'DRAFT',
      destinationWarehouseName: 'Far store',
      dispatchedAt: null,
      items: [{ sku: 'TRF-2', productName: 'Product TRF-2', variantName: 'Default' }],
    });

    const steps = (step: string, body: object) =>
      t
        .http()
        .post(`/api/v1/inventory/transfers/${id}/${step}`)
        .set(auth(local, tenant.tenantId))
        .set('idempotency-key', key())
        .send(body);
    await steps('dispatch', {}).expect(200);
    // Only staff of the receiving branch can say what arrived there.
    await steps('receive', { items: [{ variantId, quantity: 2 }] }).expect(403);

    const cashier = await hire(t, owner, tenant.tenantId, 'Cashier', [tenant.branchId]);
    await t
      .http()
      .get('/api/v1/inventory/transfers/destinations')
      .set(auth(cashier, tenant.tenantId))
      .expect(403);
  });

  it('reserves, releases, consumes and expires stock', async () => {
    const { variantId } = await createProduct(t, owner, tenant.tenantId, 'RSV-1');
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, 5).expect(201);
    const reserve = (quantity: number, ttlMinutes?: number) =>
      t
        .http()
        .post('/api/v1/inventory/reservations')
        .set(auth(owner, tenant.tenantId))
        .set('idempotency-key', key())
        .send({
          warehouseId: tenant.warehouseId,
          variantId,
          quantity,
          referenceType: 'order',
          referenceId: 'ORD-1',
          ttlMinutes,
        });

    const r1 = await reserve(3).expect(201);
    expect(await balance(tenant.warehouseId, variantId)).toMatchObject({
      onHand: 5,
      reserved: 3,
      available: 2,
    });
    await reserve(3).expect(409);
    // Reserved stock cannot be removed by an adjustment either.
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, -3).expect(409);

    await t
      .http()
      .post(`/api/v1/inventory/reservations/${r1.body.data.id}/consume`)
      .set(auth(owner, tenant.tenantId))
      .expect(200);
    expect(await balance(tenant.warehouseId, variantId)).toMatchObject({ onHand: 2, reserved: 0 });
    await t
      .http()
      .post(`/api/v1/inventory/reservations/${r1.body.data.id}/release`)
      .set(auth(owner, tenant.tenantId))
      .expect(409);

    const r2 = await reserve(2).expect(201);
    await t.prisma.stockReservation.update({
      where: { id: r2.body.data.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await t.app.get(ReservationsService).expireDue()).toBe(1);
    expect(await t.app.get(ReservationsService).expireDue()).toBe(0);
    expect(await balance(tenant.warehouseId, variantId)).toMatchObject({ onHand: 2, reserved: 0 });
    await expectLedgerConsistent(tenant.warehouseId, variantId);
  });

  it('flags low stock and emits an alert event when crossing the threshold', async () => {
    const res = await t
      .http()
      .post('/api/v1/products')
      .set(auth(owner, tenant.tenantId))
      .send({
        name: 'Rice 5kg',
        status: 'ACTIVE',
        variants: [{ sku: 'RICE-5', name: '5kg', price: '650', lowStockThreshold: 5 }],
      })
      .expect(201);
    const variantId = res.body.data.variants[0].id;
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, 10).expect(201);
    await adjust(t, owner, tenant.tenantId, tenant.warehouseId, variantId, -6).expect(201);

    const low = await t
      .http()
      .get('/api/v1/inventory/balances')
      .query({ lowStock: 'true' })
      .set(auth(owner, tenant.tenantId))
      .expect(200);
    expect(low.body.data.map((b: { sku: string }) => b.sku)).toContain('RICE-5');
    const events = await t.prisma.outboxEvent.findMany({
      where: { tenantId: tenant.tenantId, type: 'inventory.low_stock' },
    });
    expect(events).toHaveLength(1);
  });

  it('the movement ledger is immutable', async () => {
    await expect(
      t.prisma.$executeRawUnsafe(`UPDATE inventory_movements SET quantity = 999`),
    ).rejects.toThrow(/append-only/);
    await expect(t.prisma.$executeRawUnsafe(`DELETE FROM inventory_movements`)).rejects.toThrow(
      /append-only/,
    );
  });
});
