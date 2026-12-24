import { PERMISSIONS, type PermissionKey } from '@zylvexa/contracts';
import { randomUUID } from 'node:crypto';
import { AppConfigService } from '../src/config/app-config.service';
import { type MailMessage, type MailService } from '../src/infrastructure/mail/mail.service';
import { type DeadLetterService } from '../src/infrastructure/queue/dead-letter.service';
import { UserTokensService } from '../src/modules/auth/user-tokens.service';
import { CustomerPasswordResetsService } from '../src/modules/customers/customer-password-resets.service';
import { EmailProcessor } from '../src/modules/notifications/email.processor';
import { NotificationLogService } from '../src/modules/notifications/notification-log.service';
import { InvitationsService } from '../src/modules/tenants/invitations.service';
import {
  adjust,
  auth,
  createProduct,
  createTenant,
  createTestApp,
  key,
  PASSWORD,
  register,
  type Session,
  type TestContext,
  uniqueEmail,
} from './utils';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** What anyone may call without an account. A new public route must be added here on purpose. */
const PUBLIC = [
  'get /api/health/live',
  'get /api/health/ready',
  // Nginx keeps this one inside the server.
  'get /api/metrics',
  'post /api/v1/auth/register',
  'post /api/v1/auth/login',
  'post /api/v1/auth/refresh',
  'post /api/v1/auth/forgot-password',
  'post /api/v1/auth/reset-password',
  'post /api/v1/auth/verify-email',
  'get /api/v1/storefront/tenant',
  'get /api/v1/storefront/categories',
  'get /api/v1/storefront/products',
  'get /api/v1/storefront/products/:slug',
  'post /api/v1/storefront/auth/register',
  'post /api/v1/storefront/auth/login',
  'post /api/v1/storefront/auth/forgot-password',
  'post /api/v1/storefront/auth/reset-password',
  'post /api/v1/storefront/orders/track',
  // Signed by the payment provider
  'post /api/v1/webhooks/payments/sslcommerz',
  'post /api/v1/webhooks/subscriptions/sslcommerz',
];

/** Routes whose own spec tries them with the ids of another business, customer or user. */
const TRIED_ELSEWHERE = [
  /\/auth\/sessions\//,
  /\/storefront\//,
  /\/orders\//,
  /\/customers\//,
  /\/subscription\/invoices\//,
  /\/pos\/(sessions|sales)\//,
  /\/(purchase-orders|goods-receipts|supplier-returns|supplier-payments)\//,
  // Not an id: the name of a setting
  /\/settings\/:key$/,
];

describe('Security (e2e)', () => {
  let t: TestContext;
  let routes: { method: Method; path: string }[];
  let ownerA: Session;
  let ownerB: Session;
  let a: Awaited<ReturnType<typeof createTenant>>;
  let b: Awaited<ReturnType<typeof createTenant>>;

  const call = (method: Method, path: string, as: Session, tenantId?: string, body?: object) => {
    const req = t
      .http()
      [method](path.startsWith('/api') ? path : `/api/v1${path}`)
      .set({ ...auth(as, tenantId), 'idempotency-key': key() });
    return body ? req.send(body) : req;
  };

  async function createRole(name: string, permissions: PermissionKey[], allBranches = false) {
    const body = { name, permissions, allBranches };
    const res = await call('post', '/roles', ownerA, a.tenantId, body).expect(201);
    return res.body.data.id as string;
  }

  /** Makes a new user a member of business A. */
  async function hire(roleId: string, branchIds: string[] = []) {
    const session = await register(t, 'staff');
    const body = { email: session.email, roleIds: [roleId], branchIds };
    const inv = await call('post', '/invitations', ownerA, a.tenantId, body).expect(201);
    const issued = await t.app.get(InvitationsService).issueToken(inv.body.data.id);
    const accepted = await call('post', '/invitations/accept', session, undefined, {
      token: issued!.token,
    }).expect(200);
    return { session, memberId: accepted.body.data.membershipId as string };
  }

  const systemRole = async (name: string) =>
    (await t.prisma.role.findFirstOrThrow({ where: { tenantId: a.tenantId, name } })).id;

  beforeAll(async () => {
    t = await createTestApp();
    const layers: { route?: { path: string; methods: Record<string, boolean> } }[] = t.app
      .getHttpAdapter()
      .getInstance().router.stack;
    routes = layers.flatMap(({ route }) => {
      const methods = Object.keys(route?.methods ?? {});
      // Nest's own fallbacks answer to every method.
      return methods.length === 1 ? [{ method: methods[0] as Method, path: route!.path }] : [];
    });
    ownerA = await register(t, 'sec-owner-a');
    ownerB = await register(t, 'sec-owner-b');
    a = await createTenant(t, ownerA, 'Secure Shop A');
    b = await createTenant(t, ownerB, 'Secure Shop B');
  });
  afterAll(() => t.app.close());

  describe('every route', () => {
    it('needs a login, except the public ones', async () => {
      expect(routes.length).toBeGreaterThan(150);
      const names = routes.map((r) => `${r.method} ${r.path}`);
      expect(names).toEqual(expect.arrayContaining(PUBLIC));
      const open: string[] = [];
      for (const { method, path } of routes) {
        if (PUBLIC.includes(`${method} ${path}`)) continue;
        const res = await t
          .http()
          [method](path.replace(/:\w+/g, randomUUID()))
          .set({ 'x-tenant-id': a.tenantId, 'x-storefront-host': `${a.slug}.zylvexa.test` });
        if (res.status !== 401) open.push(`${method} ${path} → ${res.status}`);
      }
      expect(open).toEqual([]);
    });

    it('refuses the ids of another business', async () => {
      const make = async (path: string, body: object) =>
        (await call('post', path, ownerB, b.tenantId, body).expect(201)).body.data.id as string;
      const { productId, variantId } = await createProduct(t, ownerB, b.tenantId, 'SEC-B');
      const other = await make('/warehouses', {
        branchId: b.branchId,
        name: 'Second',
        code: 'SEC-B2',
      });
      await adjust(t, ownerB, b.tenantId, b.warehouseId, variantId, 20).expect(201);
      const role = await make('/roles', { name: 'Theirs', permissions: ['products.read'] });
      const member = await t.prisma.tenantMembership.findFirstOrThrow({
        where: { tenantId: b.tenantId },
      });
      const image = { url: 'https://example.com/b.png' };
      const items = [{ variantId, quantity: 1 }];

      // First part of the path: the id of B's own record, and valid bodies for what changes it.
      const theirs: Record<string, { id: string; bodies?: Record<string, object> }> = {
        tenants: { id: b.tenantId },
        domains: { id: await make('/tenants/current/domains', { domain: 'b.example.com' }) },
        members: {
          id: member.id,
          bodies: {
            status: { status: 'SUSPENDED' },
            roles: { roleIds: [await systemRole('Cashier')] },
            branches: { branchIds: [] },
          },
        },
        invitations: {
          id: await make('/invitations', { email: uniqueEmail('b-staff'), roleIds: [role] }),
        },
        roles: { id: role },
        branches: { id: b.branchId },
        warehouses: { id: b.warehouseId, bodies: { locations: { code: 'X1' } } },
        products: {
          id: productId,
          bodies: {
            variants: { sku: 'STOLEN', name: 'Stolen', price: '1' },
            images: image,
          },
        },
        categories: { id: await make('/categories', { name: 'Theirs' }) },
        brands: { id: await make('/brands', { name: 'Theirs' }) },
        suppliers: { id: await make('/suppliers', { name: 'Theirs' }) },
        terminals: {
          id: await make('/pos/terminals', {
            warehouseId: b.warehouseId,
            name: 'Till',
            code: 'SEC-B',
          }),
        },
        transfers: {
          id: await make('/inventory/transfers', {
            sourceWarehouseId: b.warehouseId,
            destinationWarehouseId: other,
            items,
          }),
          bodies: { receive: { items } },
        },
        reservations: {
          id: await make('/inventory/reservations', {
            warehouseId: b.warehouseId,
            variantId,
            quantity: 1,
            referenceType: 'order',
            referenceId: randomUUID(),
          }),
        },
      };
      const inner: Record<string, string> = {
        variantId,
        imageId: await make(`/products/${productId}/images`, image),
      };

      const tables = async () => {
        const where = { tenantId: b.tenantId };
        const orderBy = { id: 'asc' as const };
        const p = t.prisma;
        return JSON.stringify([
          await p.tenant.findUnique({ where: { id: b.tenantId } }),
          await p.tenantDomain.findMany({ where, orderBy }),
          await p.tenantMembership.findMany({ where, orderBy, include: { roles: true } }),
          await p.invitation.findMany({ where, orderBy }),
          await p.role.findMany({ where, orderBy, include: { permissions: true } }),
          await p.branch.findMany({ where, orderBy }),
          await p.warehouse.findMany({ where, orderBy, include: { locations: true } }),
          await p.product.findMany({ where, orderBy, include: { variants: true, images: true } }),
          await p.category.findMany({ where, orderBy }),
          await p.brand.findMany({ where, orderBy }),
          await p.supplier.findMany({ where, orderBy }),
          await p.posTerminal.findMany({ where, orderBy }),
          await p.stockTransfer.findMany({ where, orderBy }),
          await p.stockReservation.findMany({ where, orderBy }),
          await p.inventoryBalance.findMany({ where, orderBy: { variantId: 'asc' } }),
        ]);
      };

      const before = await tables();
      const wrong: string[] = [];
      let tried = 0;
      for (const { method, path } of routes) {
        if (!path.includes(':') || PUBLIC.includes(`${method} ${path}`)) continue;
        if (TRIED_ELSEWHERE.some((r) => r.test(path))) continue;
        const parts = path.split('/');
        const at = parts.findIndex((p) => p.startsWith(':'));
        const resource = theirs[parts[at - 1]];
        if (!resource) {
          wrong.push(`${method} ${path}: add it to this test`);
          continue;
        }
        const url = path.replace(/:(\w+)/g, (_, name: string) => inner[name] ?? resource.id);
        const body = resource.bodies?.[parts[at + 1]] ?? {};
        const res = await call(
          method,
          url,
          ownerA,
          a.tenantId,
          method === 'get' ? undefined : body,
        );
        // 400 would only mean that the body was refused before anyone looked at the id.
        if (![403, 404].includes(res.status)) wrong.push(`${method} ${path} → ${res.status}`);
        tried++;
      }
      expect(wrong).toEqual([]);
      expect(tried).toBeGreaterThan(35);
      expect(await tables()).toBe(before);
    });
  });

  describe('sign-in', () => {
    const login = (email: string, password: string) =>
      t.http().post('/api/v1/auth/login').send({ email, password });

    it('locks the account when the wrong passwords come all at once', async () => {
      const { email } = await register(t, 'race');
      await Promise.all(Array.from({ length: 5 }, () => login(email, 'wrong-password-1')));
      await login(email, PASSWORD).expect(423);
    });

    it('never shows a script the refresh token that is in the cookie', async () => {
      const { email } = await register(t, 'cookie');
      const res = await login(email, PASSWORD).expect(200);
      const cookie = String(res.headers['set-cookie']).split(';')[0];
      const refreshed = await t
        .http()
        .post('/api/v1/auth/refresh')
        .set({ cookie, 'x-client-type': 'native' })
        .send({})
        .expect(200);
      expect(refreshed.body.data.accessToken).toBeDefined();
      expect(refreshed.body.data.refreshToken).toBeUndefined();
      expect(String(refreshed.headers['set-cookie'])).toContain('HttpOnly');
    });

    it('gives native clients the token in the body, and no cookie', async () => {
      const { refreshToken } = await register(t, 'native');
      const res = await t
        .http()
        .post('/api/v1/auth/refresh')
        .set('x-client-type', 'native')
        .send({ refreshToken })
        .expect(200);
      expect(res.body.data.refreshToken).toBeDefined();
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('cancels open reset links when the password is changed', async () => {
      const s = await register(t, 'changed');
      const token = await t.app.get(UserTokensService).issue(s.userId, 'PASSWORD_RESET');
      await call('post', '/auth/change-password', s, undefined, {
        currentPassword: PASSWORD,
        newPassword: 'My-0wn-new-choice',
      }).expect(200);
      await t
        .http()
        .post('/api/v1/auth/reset-password')
        .send({ token, password: 'Att4cker-choice' })
        .expect(400);
    });
  });

  describe('members limited to some branches', () => {
    it('cannot hand out or take away access to other branches', async () => {
      const staffPermissions: PermissionKey[] = [
        PERMISSIONS.MEMBERS_READ,
        PERMISSIONS.MEMBERS_INVITE,
        PERMISSIONS.MEMBERS_MANAGE,
        PERMISSIONS.ROLES_READ,
        PERMISSIONS.ROLES_MANAGE,
        PERMISSIONS.PRODUCTS_READ,
      ];
      const hr = await createRole('Branch HR', staffPermissions);
      const local = await createRole('Local', [PERMISSIONS.PRODUCTS_READ]);
      const everywhere = await createRole('Everywhere', [PERMISSIONS.PRODUCTS_READ], true);
      const second = await call('post', '/branches', ownerA, a.tenantId, {
        name: 'Second',
        code: 'SEC-2',
      }).expect(201);

      const { session: limited } = await hire(hr, [a.branchId]);
      const near = await hire(local, [a.branchId]);
      const far = await hire(local, [second.body.data.id]);
      const all = await hire(everywhere);
      const as = (method: Method, path: string, body: object) =>
        call(method, path, limited, a.tenantId, body);

      await as('put', `/members/${near.memberId}/roles`, { roleIds: [everywhere] }).expect(403);
      await as('post', '/invitations', {
        email: uniqueEmail('friend'),
        roleIds: [everywhere],
      }).expect(403);
      await as('patch', `/roles/${everywhere}`, { name: 'Mine now' }).expect(403);
      for (const { memberId } of [far, all]) {
        await as('put', `/members/${memberId}/branches`, { branchIds: [] }).expect(403);
        await as('patch', `/members/${memberId}/status`, { status: 'SUSPENDED' }).expect(403);
      }
      // Their own branch is still theirs to manage.
      await as('put', `/members/${near.memberId}/roles`, { roleIds: [local] }).expect(200);
      await as('patch', `/members/${near.memberId}/status`, { status: 'SUSPENDED' }).expect(200);
    });
  });

  it('keeps an owner when two owners remove each other at once', async () => {
    const ownerRole = await systemRole('Owner');
    const cashier = await systemRole('Cashier');
    const { session: second, memberId } = await hire(ownerRole);
    const first = await t.prisma.tenantMembership.findFirstOrThrow({
      where: { tenantId: a.tenantId, userId: ownerA.userId },
    });
    const demote = (as: Session, id: string) =>
      call('put', `/members/${id}/roles`, as, a.tenantId, { roleIds: [cashier] });
    const results = await Promise.all([demote(ownerA, memberId), demote(second, first.id)]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(
      await t.prisma.membershipRole.count({ where: { tenantId: a.tenantId, roleId: ownerRole } }),
    ).toBe(1);
    // Later tests need the first owner.
    await t.prisma.membershipRole.updateMany({
      where: { membershipId: first.id },
      data: { roleId: ownerRole },
    });
  });

  it('shows cost prices only to those who work with them', async () => {
    const { productId } = await createProduct(t, ownerA, a.tenantId, 'SEC-COST');
    const { session: cashier } = await hire(await systemRole('Cashier'), [a.branchId]);
    const { session: manager } = await hire(await systemRole('Manager'), [a.branchId]);
    const cost = async (as: Session, path: string) => {
      const { data } = (await call('get', path, as, a.tenantId).expect(200)).body;
      const [product] = Array.isArray(data) ? data : [data];
      return (product.variants?.[0] ?? product).costPrice;
    };
    for (const path of [
      `/products/${productId}`,
      '/products?search=SEC-COST',
      '/products/lookup?code=SEC-COST',
    ]) {
      expect(await cost(cashier, path)).toBeNull();
      expect(await cost(manager, path)).toBe('60');
    }
  });

  describe('emails to other people', () => {
    it('limits invitations per address and per sender', async () => {
      const roleIds = [await systemRole('Cashier')];
      const invite = (email: string) =>
        call('post', '/invitations', ownerB, b.tenantId, { email, roleIds: [roleB] });
      const roleB = (
        await t.prisma.role.findFirstOrThrow({ where: { tenantId: b.tenantId, name: 'Cashier' } })
      ).id;
      const victim = uniqueEmail('victim');
      for (let i = 0; i < 5; i++) await invite(victim).expect(201);
      const refused = await invite(victim).expect(429);
      expect(refused.body.error.code).toBe('RATE_LIMITED');
      // Another business cannot go on where the first one stopped.
      await call('post', '/invitations', ownerA, a.tenantId, { email: victim, roleIds }).expect(
        429,
      );

      await t.prisma.invitation.createMany({
        data: Array.from({ length: 50 }, () => ({
          tenantId: b.tenantId,
          email: uniqueEmail('many'),
          roleIds: [],
          branchIds: [],
          invitedById: ownerB.userId,
          expiresAt: new Date(),
        })),
      });
      await invite(uniqueEmail('one-more')).expect(429);
    });

    it('sends only a few links per hour, and the last one keeps working', async () => {
      const { userId, email } = await register(t, 'flooded');
      const sent: MailMessage[] = [];
      const mail = { send: async (m: MailMessage) => void sent.push(m) } as unknown as MailService;
      const processor = new EmailProcessor(
        t.prisma,
        mail,
        t.app.get(UserTokensService),
        t.app.get(CustomerPasswordResetsService),
        t.app.get(InvitationsService),
        new NotificationLogService(t.prisma),
        t.app.get(AppConfigService),
        undefined as unknown as DeadLetterService,
      );
      const ask = () =>
        processor.process({
          data: {
            eventId: randomUUID(),
            type: 'user.password_reset_requested',
            payload: { userId },
            tenantId: null,
          },
        } as unknown as Parameters<EmailProcessor['process']>[0]);
      for (let i = 0; i < 5; i++) expect(await ask()).toBe('sent');
      expect(await ask()).toBe('skipped');
      expect(sent.map((m) => m.to)).toEqual(Array(5).fill(email));
      const token = /token=([\w-]+)/.exec(sent[4].text)![1];
      await t
        .http()
        .post('/api/v1/auth/reset-password')
        .send({ token, password: 'Br4nd-new-choice' })
        .expect(200);
    });
  });

  it('lets a claimed domain go to the business that proves it', async () => {
    const domain = 'shop.example.org';
    const claim = async (as: Session, tenantId: string) =>
      (await call('post', '/tenants/current/domains', as, tenantId, { domain }).expect(201)).body
        .data.id as string;
    const visit = () => t.http().get('/api/v1/storefront/tenant').set('x-storefront-host', domain);
    // B claims the domain first and never verifies it.
    const squatted = await claim(ownerB, b.tenantId);
    const own = await claim(ownerA, a.tenantId);
    await call('post', '/tenants/current/domains', ownerA, a.tenantId, { domain }).expect(409);
    await visit().expect(404);

    const verify = (id: string) =>
      t.prisma.tenantDomain.update({ where: { id }, data: { verifiedAt: new Date() } });
    await verify(own);
    expect((await visit().expect(200)).body.data.id).toBe(a.tenantId);
    // The database itself refuses a second verified owner.
    await expect(verify(squatted)).rejects.toMatchObject({ code: 'P2002' });
  });
});
