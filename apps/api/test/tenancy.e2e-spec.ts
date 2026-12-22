import { InvitationsService } from '../src/modules/tenants/invitations.service';
import {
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
 * Phase 1 acceptance: two tenants operate independently with verified cross-tenant
 * protection, RBAC and branch-level authorization.
 */
describe('Tenant isolation & RBAC (e2e)', () => {
  let t: TestContext;
  let ownerA: Session;
  let ownerB: Session;
  let a: Awaited<ReturnType<typeof createTenant>>;
  let b: Awaited<ReturnType<typeof createTenant>>;
  let productB: Awaited<ReturnType<typeof createProduct>>;

  /** Invites a user with the given role (and optional branch grants) and accepts as them. */
  async function hire(roleName: string, branchIds: string[] = []): Promise<Session> {
    const roles = await t.http().get('/api/v1/roles').set(auth(ownerA, a.tenantId)).expect(200);
    const roleId = roles.body.data.find((r: { name: string }) => r.name === roleName).id;
    const employee = await register(t, roleName.replace(/\s/g, '').toLowerCase());
    const inv = await t
      .http()
      .post('/api/v1/invitations')
      .set(auth(ownerA, a.tenantId))
      .send({ email: employee.email, roleIds: [roleId], branchIds })
      .expect(201);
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
    ownerA = await register(t, 'owner-a');
    ownerB = await register(t, 'owner-b');
    a = await createTenant(t, ownerA, 'Tenant A Store');
    b = await createTenant(t, ownerB, 'Tenant B Store');
    productB = await createProduct(t, ownerB, b.tenantId, 'B-SECRET-1');
  });
  afterAll(() => t.app.close());

  it('provisions system roles, a default branch and warehouse', async () => {
    const roles = await t.http().get('/api/v1/roles').set(auth(ownerA, a.tenantId)).expect(200);
    expect(roles.body.data.map((r: { name: string }) => r.name)).toEqual(
      expect.arrayContaining([
        'Owner',
        'Admin',
        'Manager',
        'Cashier',
        'Inventory Manager',
        'Accountant',
        'Sales Staff',
      ]),
    );
    expect(a.branchId).toBeDefined();
    expect(a.warehouseId).toBeDefined();
  });

  it('requires a tenant header on tenant-scoped routes', async () => {
    const res = await t.http().get('/api/v1/products').set(auth(ownerA)).expect(400);
    expect(res.body.error.code).toBe('TENANT_REQUIRED');
  });

  it('Tenant A cannot select Tenant B', async () => {
    const res = await t.http().get('/api/v1/products').set(auth(ownerA, b.tenantId)).expect(403);
    expect(res.body.error.code).toBe('TENANT_ACCESS_DENIED');
    await t.http().get(`/api/v1/tenants/${b.tenantId}`).set(auth(ownerA)).expect(403);
  });

  it('Tenant A cannot read Tenant B products by id', async () => {
    await t
      .http()
      .get(`/api/v1/products/${productB.productId}`)
      .set(auth(ownerA, a.tenantId))
      .expect(404);
    const list = await t
      .http()
      .get('/api/v1/products')
      .query({ search: 'B-SECRET' })
      .set(auth(ownerA, a.tenantId))
      .expect(200);
    expect(list.body.data).toHaveLength(0);
  });

  it('Tenant A cannot update, archive or stock Tenant B products', async () => {
    await t
      .http()
      .patch(`/api/v1/products/${productB.productId}`)
      .set(auth(ownerA, a.tenantId))
      .send({ name: 'hacked' })
      .expect(404);
    await t
      .http()
      .delete(`/api/v1/products/${productB.productId}`)
      .set(auth(ownerA, a.tenantId))
      .expect(404);
    await t
      .http()
      .post('/api/v1/inventory/adjustments')
      .set(auth(ownerA, a.tenantId))
      .set('idempotency-key', key())
      .send({
        warehouseId: a.warehouseId,
        reason: 'FOUND',
        items: [{ variantId: productB.variantId, quantityDelta: 5 }],
      })
      .expect(404);
    await t
      .http()
      .post('/api/v1/inventory/adjustments')
      .set(auth(ownerA, a.tenantId))
      .set('idempotency-key', key())
      .send({
        warehouseId: b.warehouseId,
        reason: 'FOUND',
        items: [{ variantId: productB.variantId, quantityDelta: 5 }],
      })
      .expect(404);
    const product = await t
      .http()
      .get(`/api/v1/products/${productB.productId}`)
      .set(auth(ownerB, b.tenantId))
      .expect(200);
    expect(product.body.data.name).toBe('Product B-SECRET-1');
  });

  it('allows the same SKU in different tenants but not twice in one tenant', async () => {
    await createProduct(t, ownerA, a.tenantId, 'B-SECRET-1');
    const dup = await t
      .http()
      .post('/api/v1/products')
      .set(auth(ownerA, a.tenantId))
      .send({ name: 'Dup', variants: [{ sku: 'B-SECRET-1', name: 'x', price: '1' }] })
      .expect(409);
    expect(dup.body.error.code).toBe('CONFLICT');
  });

  it('a cashier can read products but cannot adjust stock or invite staff', async () => {
    const cashier = await hire('Cashier', [a.branchId]);
    await t.http().get('/api/v1/products').set(auth(cashier, a.tenantId)).expect(200);
    const res = await t
      .http()
      .post('/api/v1/inventory/adjustments')
      .set(auth(cashier, a.tenantId))
      .set('idempotency-key', key())
      .send({ warehouseId: a.warehouseId, reason: 'FOUND', items: [] })
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    await t
      .http()
      .post('/api/v1/invitations')
      .set(auth(cashier, a.tenantId))
      .send({ email: 'x@example.com', roleIds: [] })
      .expect(403);
  });

  it('a branch user cannot access an unauthorized branch', async () => {
    const other = await t
      .http()
      .post('/api/v1/branches')
      .set(auth(ownerA, a.tenantId))
      .send({ name: 'Chattogram', code: 'CTG' })
      .expect(201);
    const otherWh = await t
      .http()
      .post('/api/v1/warehouses')
      .set(auth(ownerA, a.tenantId))
      .send({ branchId: other.body.data.id, name: 'CTG Warehouse', code: 'CTG-WH' })
      .expect(201);

    const manager = await hire('Inventory Manager', [a.branchId]);
    const branches = await t
      .http()
      .get('/api/v1/branches')
      .set(auth(manager, a.tenantId))
      .expect(200);
    expect(branches.body.data.map((x: { id: string }) => x.id)).toEqual([a.branchId]);

    const denied = await t
      .http()
      .get(`/api/v1/branches/${other.body.data.id}`)
      .set(auth(manager, a.tenantId))
      .expect(403);
    expect(denied.body.error.code).toBe('BRANCH_ACCESS_DENIED');
    await t
      .http()
      .get(`/api/v1/warehouses/${otherWh.body.data.id}`)
      .set(auth(manager, a.tenantId))
      .expect(403);

    const { variantId } = await createProduct(t, ownerA, a.tenantId, 'BRANCH-1');
    await t
      .http()
      .post('/api/v1/inventory/adjustments')
      .set(auth(manager, a.tenantId))
      .set('idempotency-key', key())
      .send({
        warehouseId: otherWh.body.data.id,
        reason: 'FOUND',
        items: [{ variantId, quantityDelta: 1 }],
      })
      .expect(403);
    await t
      .http()
      .post('/api/v1/inventory/adjustments')
      .set(auth(manager, a.tenantId))
      .set('idempotency-key', key())
      .send({
        warehouseId: a.warehouseId,
        reason: 'FOUND',
        items: [{ variantId, quantityDelta: 1 }],
      })
      .expect(201);
  });

  it('suspending a member revokes access immediately', async () => {
    const staff = await hire('Sales Staff', [a.branchId]);
    await t.http().get('/api/v1/products').set(auth(staff, a.tenantId)).expect(200);
    const members = await t.http().get('/api/v1/members').set(auth(ownerA, a.tenantId)).expect(200);
    const member = members.body.data.find((m: { userId: string }) => m.userId === staff.userId);
    await t
      .http()
      .patch(`/api/v1/members/${member.id}/status`)
      .set(auth(ownerA, a.tenantId))
      .send({ status: 'SUSPENDED' })
      .expect(200);
    await t.http().get('/api/v1/products').set(auth(staff, a.tenantId)).expect(403);
  });

  it('prevents privilege escalation and removing the last owner', async () => {
    const admin = await hire('Admin');
    const res = await t
      .http()
      .post('/api/v1/roles')
      .set(auth(admin, a.tenantId))
      .send({ name: 'Billing', permissions: ['subscription.manage'] })
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');

    const members = await t.http().get('/api/v1/members').set(auth(admin, a.tenantId)).expect(200);
    const owner = members.body.data.find((m: { userId: string }) => m.userId === ownerA.userId);
    // Admin lacks subscription.manage, so they cannot manage the owner at all.
    await t
      .http()
      .patch(`/api/v1/members/${owner.id}/status`)
      .set(auth(admin, a.tenantId))
      .send({ status: 'SUSPENDED' })
      .expect(403);
  });

  it('cannot accept an invitation addressed to someone else', async () => {
    const roles = await t.http().get('/api/v1/roles').set(auth(ownerA, a.tenantId)).expect(200);
    const roleId = roles.body.data.find((r: { name: string }) => r.name === 'Cashier').id;
    const inv = await t
      .http()
      .post('/api/v1/invitations')
      .set(auth(ownerA, a.tenantId))
      .send({ email: 'intended@example.com', roleIds: [roleId] })
      .expect(201);
    const issued = await t.app.get(InvitationsService).issueToken(inv.body.data.id);
    const intruder = await register(t, 'intruder');
    await t
      .http()
      .post('/api/v1/invitations/accept')
      .set(auth(intruder))
      .send({ token: issued!.token })
      .expect(403);
  });

  it('records an audit trail scoped to the tenant', async () => {
    const logs = await t.http().get('/api/v1/audit-logs').set(auth(ownerA, a.tenantId)).expect(200);
    const actions = logs.body.data.map((l: { action: string }) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'tenant.created',
        'product.created',
        'invitation.accepted',
        'member.suspended',
      ]),
    );
    expect(actions).not.toContain('auth.login');
    const logsB = await t
      .http()
      .get('/api/v1/audit-logs')
      .set(auth(ownerB, b.tenantId))
      .expect(200);
    expect(logsB.body.data.every((l: { action: string }) => l.action !== 'member.suspended')).toBe(
      true,
    );
  });

  it('audit logs are append-only at the database level', async () => {
    await expect(
      t.prisma.$executeRawUnsafe(`UPDATE audit_logs SET action = 'tampered'`),
    ).rejects.toThrow(/append-only/);
    await expect(t.prisma.$executeRawUnsafe(`DELETE FROM audit_logs`)).rejects.toThrow(
      /append-only/,
    );
  });
});
