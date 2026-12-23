/**
 * Development seed: syncs the permission catalog and creates a demo business with products,
 * opening stock and an open online store. Idempotent: re-running skips what already exists.
 * Never run against production.
 *
 *   pnpm --filter @zylvexa/api prisma:seed
 *
 * Demo login (override with SEED_OWNER_EMAIL / SEED_OWNER_PASSWORD):
 *   demo-owner@zylvexa.test / DemoOwner#2026
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { TenantsService } from '../src/modules/tenants/tenants.service';
import { MembershipResolver } from '../src/modules/tenants/membership-resolver.service';
import { TaxonomyService } from '../src/modules/catalog/taxonomy.service';
import { ProductsService } from '../src/modules/catalog/products.service';
import { AdjustmentsService } from '../src/modules/inventory/adjustments.service';
import { RolesService } from '../src/modules/roles/roles.service';
import { OnlineStoreService } from '../src/modules/storefront/online-store.service';

const EMAIL = (process.env.SEED_OWNER_EMAIL ?? 'demo-owner@zylvexa.test').toLowerCase();
const PASSWORD = process.env.SEED_OWNER_PASSWORD ?? 'DemoOwner#2026';
const SLUG = process.env.SEED_TENANT_SLUG ?? 'demo-shop';

const PRODUCTS = [
  {
    name: 'Cotton T-Shirt',
    category: 'Clothing',
    variants: [
      ['TSHIRT-S', 'Small', '450.00', 40],
      ['TSHIRT-M', 'Medium', '450.00', 35],
      ['TSHIRT-L', 'Large', '480.00', 3],
    ],
  },
  {
    name: 'Denim Jeans',
    category: 'Clothing',
    variants: [
      ['JEANS-32', '32', '1650.00', 20],
      ['JEANS-34', '34', '1650.00', 12],
    ],
  },
  {
    name: 'Wireless Earbuds',
    category: 'Electronics',
    variants: [['EARBUDS-BLK', 'Black', '2490.00', 15]],
  },
  {
    name: 'Power Bank 10000mAh',
    category: 'Electronics',
    variants: [['PB-10K', 'Default', '1890.00', 2]],
  },
  { name: 'Ceramic Mug', category: 'Home', variants: [['MUG-WHT', 'White', '320.00', 60]] },
] as const;

async function main() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Refusing to seed a production environment');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const get = <T>(type: new (...args: never[]) => T) => app.get(type, { strict: false });
    const prisma = get(PrismaService);
    await get(RolesService).syncPermissionCatalog();

    let user = await prisma.user.findUnique({ where: { email: EMAIL } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: EMAIL,
          name: 'Demo Owner',
          passwordHash: await get(PasswordService).hash(PASSWORD),
          emailVerifiedAt: new Date(),
        },
      });
    }

    const ownerId = user.id;
    /** Lets the demo shop take online orders, unless its online store was set up before. */
    const openStore = async (tenantId: string): Promise<boolean> => {
      const stores = get(OnlineStoreService);
      const ctx = await get(MembershipResolver).resolve(ownerId, tenantId);
      const warehouse = await prisma.warehouse.findFirst({
        where: { tenantId, code: 'MAIN-WH' },
      });
      if (!ctx || !warehouse || (await stores.find(tenantId))) return false;
      await stores.update(ctx, {
        acceptsOrders: true,
        warehouseId: warehouse.id,
        deliveryFee: '60.00',
      });
      return true;
    };

    const existing = await prisma.tenant.findUnique({ where: { slug: SLUG } });
    if (existing) {
      // The shop may have been seeded before online orders existed.
      const opened = await openStore(existing.id);
      console.log(
        `Tenant "${SLUG}" already exists; ${opened ? 'opened its online store' : 'nothing to do'}.`,
      );
      return;
    }

    const tenant = await get(TenantsService).create(
      { userId: user.id, sessionId: 'seed', email: user.email },
      { name: 'Demo Shop', slug: SLUG, currency: 'BDT', timezone: 'Asia/Dhaka' },
    );
    const ctx = await get(MembershipResolver).resolve(user.id, tenant.id);
    if (!ctx) throw new Error('Owner membership was not created');

    const taxonomy = get(TaxonomyService);
    const categories = new Map<string, string>();
    for (const name of new Set(PRODUCTS.map((p) => p.category))) {
      categories.set(name, (await taxonomy.createCategory(ctx, { name } as never)).id);
    }

    const warehouse = await prisma.warehouse.findFirstOrThrow({
      where: { tenantId: tenant.id, code: 'MAIN-WH' },
    });
    const items: { variantId: string; quantityDelta: number }[] = [];
    for (const p of PRODUCTS) {
      const product = await get(ProductsService).create(ctx, {
        name: p.name,
        status: 'ACTIVE',
        categoryId: categories.get(p.category),
        variants: p.variants.map(([sku, name, price]) => ({
          sku,
          name,
          price,
          lowStockThreshold: 5,
        })),
      } as never);
      for (const v of product.variants) {
        const qty = p.variants.find(([sku]) => sku === v.sku)?.[3] ?? 0;
        if (qty > 0) items.push({ variantId: v.id, quantityDelta: qty });
      }
    }
    await get(AdjustmentsService).create(ctx, {
      warehouseId: warehouse.id,
      reason: 'OPENING_BALANCE',
      note: 'Seed data',
      items,
    } as never);
    await openStore(tenant.id);

    console.log(`Seeded tenant "${SLUG}" with ${PRODUCTS.length} products. Login: ${EMAIL}`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
