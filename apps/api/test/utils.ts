import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type NestExpressApplication } from '@nestjs/platform-express';
import type Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/bootstrap/setup-app';
import { PrismaService } from '../src/database/prisma.service';
import { REDIS } from '../src/infrastructure/redis/redis.module';
import { InvitationsService } from '../src/modules/tenants/invitations.service';

export interface TestContext {
  app: INestApplication;
  prisma: PrismaService;
  http: () => ReturnType<typeof request>;
}

export async function createTestApp(): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
    logger: false,
  });
  setupApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  await resetDatabase(prisma);
  await app.get<Redis>(REDIS).flushdb();
  return { app, prisma, http: () => request(app.getHttpServer()) };
}

/** Truncates business tables (keeps migrations, the permission catalog and the plans). */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    AND tablename NOT IN ('_prisma_migrations', 'permissions', 'subscription_plans')`;
  if (tables.length) {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`,
    );
  }
}

export const uniqueEmail = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;
export const key = () => `test-${randomUUID()}`;
export const PASSWORD = 'Corr3ct-Horse-Battery';

export interface Session {
  token: string;
  refreshToken: string;
  userId: string;
  email: string;
}

export async function register(ctx: TestContext, label: string): Promise<Session> {
  const email = uniqueEmail(label);
  const res = await ctx
    .http()
    .post('/api/v1/auth/register')
    .set('x-client-type', 'native')
    .send({ email, password: PASSWORD, name: `${label} user` })
    .expect(201);
  return {
    token: res.body.data.accessToken,
    refreshToken: res.body.data.refreshToken,
    userId: res.body.data.user.id,
    email,
  };
}

export async function createTenant(ctx: TestContext, session: Session, name: string) {
  const res = await ctx
    .http()
    .post('/api/v1/tenants')
    .set(auth(session))
    .send({ name })
    .expect(201);
  const tenantId: string = res.body.data.id;
  const warehouses = await ctx
    .http()
    .get('/api/v1/warehouses')
    .set(auth(session, tenantId))
    .expect(200);
  const branches = await ctx
    .http()
    .get('/api/v1/branches')
    .set(auth(session, tenantId))
    .expect(200);
  return {
    tenantId,
    slug: res.body.data.slug as string,
    warehouseId: warehouses.body.data[0].id as string,
    branchId: branches.body.data[0].id as string,
  };
}

export function auth(session: Session, tenantId?: string): Record<string, string> {
  return {
    authorization: `Bearer ${session.token}`,
    ...(tenantId ? { 'x-tenant-id': tenantId } : {}),
  };
}

export async function createProduct(
  ctx: TestContext,
  session: Session,
  tenantId: string,
  sku: string,
  extra: Record<string, unknown> = {},
) {
  const res = await ctx
    .http()
    .post('/api/v1/products')
    .set(auth(session, tenantId))
    .send({
      name: `Product ${sku}`,
      status: 'ACTIVE',
      variants: [{ sku, name: 'Default', price: '100.00', costPrice: '60' }],
      ...extra,
    })
    .expect(201);
  return {
    productId: res.body.data.id as string,
    variantId: res.body.data.variants[0].id as string,
    slug: res.body.data.slug as string,
  };
}

export function adjust(
  ctx: TestContext,
  session: Session,
  tenantId: string,
  warehouseId: string,
  variantId: string,
  delta: number,
) {
  return ctx
    .http()
    .post('/api/v1/inventory/adjustments')
    .set(auth(session, tenantId))
    .set('idempotency-key', key())
    .send({ warehouseId, reason: 'CORRECTION', items: [{ variantId, quantityDelta: delta }] });
}

/** Registers a user and makes them a member of the tenant with a system role. */
export async function hire(
  ctx: TestContext,
  owner: Session,
  tenantId: string,
  roleName: string,
  branchIds: string[] = [],
): Promise<Session> {
  const roles = await ctx.http().get('/api/v1/roles').set(auth(owner, tenantId)).expect(200);
  const roleId = roles.body.data.find((r: { name: string }) => r.name === roleName).id;
  const employee = await register(ctx, roleName.replace(/\s/g, '').toLowerCase());
  const invitation = await ctx
    .http()
    .post('/api/v1/invitations')
    .set(auth(owner, tenantId))
    .send({ email: employee.email, roleIds: [roleId], branchIds })
    .expect(201);
  const issued = await ctx.app.get(InvitationsService).issueToken(invitation.body.data.id);
  await ctx
    .http()
    .post('/api/v1/invitations/accept')
    .set(auth(employee))
    .send({ token: issued!.token })
    .expect(200);
  return employee;
}

/**
 * Creation times of 30 rows, as after an import: all the same except for the last three. Newer rows
 * at the end make PostgreSQL shuffle the equal ones, unless the query has a tie-breaker.
 */
export function importTimes(): Date[] {
  const now = Date.now();
  return Array.from({ length: 30 }, (_, i) => new Date(i < 27 ? now : now + i));
}

/** Ids (or another field) from the first three pages of a list, ten per page. */
export async function threePages(
  get: (query: string) => request.Test,
  field = 'id',
): Promise<string[]> {
  const ids: string[] = [];
  for (const page of [1, 2, 3]) {
    const res = await get(`pageSize=10&page=${page}`).expect(200);
    ids.push(...res.body.data.map((row: Record<string, string>) => row[field]));
  }
  return ids;
}
