import { randomUUID } from 'node:crypto';
import {
  auth,
  createTenant,
  createTestApp,
  importTimes,
  register,
  type Session,
  type TestContext,
  threePages,
} from './utils';

/** Rows with equal times must appear exactly once across the pages of every staff list. */
describe('Paging (e2e)', () => {
  let t: TestContext;
  let owner: Session;
  let tenantId: string;
  /** The rows each list should return, by path. */
  const expected = new Map<string, string[]>();

  beforeAll(async () => {
    t = await createTestApp();
    owner = await register(t, 'paging-owner');
    const tenant = await createTenant(t, owner, 'Paging Shop');
    tenantId = tenant.tenantId;
    const { warehouseId, branchId } = tenant;
    const db = t.prisma;
    const { userId } = owner;
    const times = importTimes();
    const ids = (rows: { id: string }[]) => rows.map((row) => row.id);
    const amounts = { currency: 'BDT', subtotal: '10', taxTotal: '0', total: '10' };

    const products = await db.product.createManyAndReturn({
      data: times.map((createdAt, i) => ({
        tenantId,
        name: `Product ${i}`,
        slug: `product-${i}`,
        createdAt,
      })),
    });
    expected.set('/products', ids(products));
    const variants = await db.productVariant.createManyAndReturn({
      data: products.map((p) => ({
        tenantId,
        productId: p.id,
        sku: p.slug,
        name: 'Standard',
        price: '10',
        currency: 'BDT',
      })),
    });
    const variantId = variants[0].id;

    await db.inventoryBalance.createMany({
      data: times.map((updatedAt, i) => ({
        tenantId,
        warehouseId,
        variantId: variants[i].id,
        onHand: 1,
        updatedAt,
      })),
    });
    expected.set('/inventory/balances', ids(variants));
    expected.set('/reports/stock-value/products', expected.get('/inventory/balances')!);
    const movements = await db.inventoryMovement.createManyAndReturn({
      data: times.map((createdAt) => ({
        tenantId,
        warehouseId,
        variantId,
        type: 'ADJUSTMENT_IN' as const,
        quantity: 1,
        balanceAfter: 1,
        createdAt,
      })),
    });
    expected.set('/inventory/movements', ids(movements));
    const adjustments = await db.stockAdjustment.createManyAndReturn({
      data: times.map((createdAt) => ({
        tenantId,
        warehouseId,
        reason: 'STOCK_COUNT' as const,
        createdById: userId,
        createdAt,
      })),
    });
    expected.set('/inventory/adjustments', ids(adjustments));
    const other = await db.warehouse.create({
      data: { tenantId, branchId, name: 'Second warehouse', code: 'WH-2' },
    });
    const transfers = await db.stockTransfer.createManyAndReturn({
      data: times.map((createdAt, i) => ({
        tenantId,
        number: `TR-${i}`,
        sourceWarehouseId: warehouseId,
        destinationWarehouseId: other.id,
        createdById: userId,
        createdAt,
      })),
    });
    expected.set('/inventory/transfers', ids(transfers));
    const reservations = await db.stockReservation.createManyAndReturn({
      data: times.map((createdAt) => ({
        tenantId,
        warehouseId,
        variantId,
        quantity: 1,
        referenceType: 'test',
        referenceId: 'paging',
        createdAt,
      })),
    });
    expected.set('/inventory/reservations', ids(reservations));

    const supplier = await db.supplier.create({ data: { tenantId, name: 'Supplier' } });
    const purchase = { ...amounts, tenantId, warehouseId, supplierId: supplier.id };
    const orders = await db.purchaseOrder.createManyAndReturn({
      data: times.map((createdAt, i) => ({
        ...purchase,
        number: `PO-${i}`,
        createdById: userId,
        createdAt,
      })),
    });
    expected.set('/purchase-orders', ids(orders));
    const receipts = await db.goodsReceipt.createManyAndReturn({
      data: times.map((createdAt, i) => ({
        ...purchase,
        number: `GR-${i}`,
        purchaseOrderId: orders[0].id,
        receivedById: userId,
        createdAt,
      })),
    });
    expected.set('/goods-receipts', ids(receipts));
    const returns = await db.supplierReturn.createManyAndReturn({
      data: times.map((createdAt, i) => ({
        ...purchase,
        number: `SR-${i}`,
        goodsReceiptId: receipts[0].id,
        reason: 'DAMAGED' as const,
        createdById: userId,
        createdAt,
      })),
    });
    expected.set('/supplier-returns', ids(returns));

    const terminal = await db.posTerminal.create({
      data: { tenantId, warehouseId, name: 'Counter', code: 'T1' },
    });
    const sessions = await db.posSession.createManyAndReturn({
      data: times.map((openedAt, i) => ({
        tenantId,
        number: `PS-${i}`,
        terminalId: terminal.id,
        warehouseId,
        cashierId: userId,
        cashierName: 'Cashier',
        currency: 'BDT',
        openingCash: '0',
        // Only one session per terminal may be open.
        status: 'CLOSED' as const,
        expectedCash: '0',
        countedCash: '0',
        cashDifference: '0',
        closedById: userId,
        openedAt,
        closedAt: openedAt,
      })),
    });
    expected.set('/pos/sessions', ids(sessions));
    const sales = await db.posSale.createManyAndReturn({
      data: times.map((createdAt, i) => ({
        ...amounts,
        tenantId,
        number: `T1-${i}`,
        sessionId: sessions[0].id,
        warehouseId,
        discountTotal: '0',
        changeDue: '0',
        createdAt,
      })),
    });
    expected.set('/pos/sales', ids(sales));

    const customer = await db.customer.create({
      data: { tenantId, email: 'paging@test.dev', name: 'Customer', passwordHash: 'x' },
    });
    const onlineOrders = await db.order.createManyAndReturn({
      data: times.map((createdAt, i) => ({
        ...amounts,
        tenantId,
        number: `ORD-${i}`,
        customerId: customer.id,
        warehouseId,
        paymentMethod: 'CASH_ON_DELIVERY' as const,
        discountTotal: '0',
        deliveryFee: '0',
        createdAt,
      })),
    });
    const shipments = await db.shipment.createManyAndReturn({
      data: onlineOrders.map(({ id: orderId, number, createdAt }) => ({
        tenantId,
        orderId,
        courier: 'OTHER' as const,
        courierName: 'Rider',
        status: 'DELIVERED' as const,
        reference: `${tenantId.slice(-12)}-${number}`,
        codAmount: '0',
        createdById: userId,
        createdAt,
      })),
    });
    expected.set('/shipments', ids(shipments));
    const orderReturns = await db.orderReturn.createManyAndReturn({
      data: onlineOrders.map(({ id: orderId, number, createdAt }) => ({
        tenantId,
        number: `RET-${number}`,
        orderId,
        status: 'REQUESTED' as const,
        reason: 'DAMAGED' as const,
        createdAt,
      })),
    });
    expected.set('/returns', ids(orderReturns));

    const logs = await db.auditLog.createManyAndReturn({
      data: times.map((createdAt) => ({
        tenantId,
        action: 'test.paging',
        entityType: 'test',
        entityId: randomUUID(),
        createdAt,
      })),
    });
    expected.set('/audit-logs', ids(logs));

    // Gives PostgreSQL the statistics of a live database. Without them it reads new rows in index
    // order, which hides a missing tie-breaker.
    await db.$executeRaw`ANALYZE`;
  });
  afterAll(() => t.app.close());

  it.each([
    ['/products'],
    ['/inventory/balances', '', 'variantId'],
    ['/reports/stock-value/products', '', 'variantId'],
    ['/inventory/movements'],
    ['/inventory/adjustments'],
    ['/inventory/transfers'],
    ['/inventory/reservations'],
    ['/purchase-orders'],
    ['/goods-receipts'],
    ['/supplier-returns'],
    ['/pos/sessions'],
    ['/pos/sales'],
    ['/shipments'],
    ['/returns'],
    ['/audit-logs', 'action=test.paging&'],
  ])('lists every row of %s once', async (path, filter = '', field = 'id') => {
    const found = await threePages(
      (query) => t.http().get(`/api/v1${path}?${filter}${query}`).set(auth(owner, tenantId)),
      field,
    );
    expect(found.sort()).toEqual([...expected.get(path)!].sort());
  });
});
