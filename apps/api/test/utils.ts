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

/** Truncates business tables (keeps migrations and the permission catalog). */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    AND tablename NOT IN ('_prisma_migrations', 'permissions')`;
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
