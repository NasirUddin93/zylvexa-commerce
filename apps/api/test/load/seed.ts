/**
 * Fills the empty database of the load tests: one large shop with cashiers and customers, and other
 * businesses around it, so that the tables are as large as on a shared server. Started by run.mjs.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { PasswordService } from '../../src/modules/auth/password.service';
import { TenantsService } from '../../src/modules/tenants/tenants.service';

const PASSWORD = process.env.LOAD_PASSWORD!;
const SHOP = { slug: 'load-shop', products: 10_000 };
const OTHERS = { count: 20, products: 1_000 };
const CASHIERS = 200;
const CUSTOMERS = 500;

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const get = <T>(type: new (...args: never[]) => T) => app.get(type, { strict: false });
  const prisma = get(PrismaService);
  // Everybody has the same password, because making one hash takes as long as a sign-in.
  const passwordHash = await get(PasswordService).hash(PASSWORD);

  /** A business with products of two variants each, all in stock. */
  async function business(slug: string, products: number): Promise<string> {
    const owner = await prisma.user.create({
      data: { email: `owner@${slug}.test`, name: 'Owner', passwordHash },
    });
    const { id } = await get(TenantsService).create(
      { userId: owner.id, sessionId: 'seed', email: owner.email },
      { name: slug, slug },
    );
    await prisma.$executeRaw`
      UPDATE tenant_subscriptions SET period_end = now() + interval '1 year',
        plan_id = (SELECT id FROM subscription_plans WHERE code = 'BUSINESS')
      WHERE tenant_id = ${id}::uuid`;
    await prisma.$executeRaw`
      INSERT INTO product_categories (id, tenant_id, name, slug, updated_at)
      SELECT gen_random_uuid(), ${id}::uuid, 'Category ' || n, 'category-' || n, now()
      FROM generate_series(1, 40) n`;
    await prisma.$executeRaw`
      INSERT INTO products (id, tenant_id, category_id, name, slug, status, tax_rate, created_at, updated_at)
      SELECT gen_random_uuid(), ${id}::uuid, c.id,
        (ARRAY['Fresh','Royal','Classic','Premium','Daily','Golden','Pure','Family'])[1 + n % 8] || ' ' ||
        (ARRAY['Rice','Soap','Biscuit','Shirt','Kettle','Notebook','Lamp','Shampoo','Tea','Noodles','Pen'])[1 + n % 11]
          || ' ' || n,
        'product-' || n, 'ACTIVE', 5, now() - n * interval '1 minute', now()
      FROM generate_series(1, ${products}::int) n
      JOIN product_categories c ON c.tenant_id = ${id}::uuid AND c.slug = 'category-' || (1 + n % 40)`;
    // Prices are multiples of 20, so that 5% tax never needs rounding in the script.
    await prisma.$executeRaw`
      INSERT INTO product_variants (id, tenant_id, product_id, sku, barcode, name, price, cost_price, currency, updated_at)
      SELECT gen_random_uuid(), p.tenant_id, p.id, 'SKU-' || n || '-' || v, 'BC-' || n || '-' || v,
        CASE v WHEN 1 THEN 'Small' ELSE 'Large' END, 20 * (1 + n::int % 50) * v, 10 * v, 'BDT', now()
      FROM products p, substring(p.slug FROM 9) n, generate_series(1, 2) v
      WHERE p.tenant_id = ${id}::uuid`;
    // Only the ledger may change stock, so the opening stock has its entry there too.
    await prisma.$executeRaw`
      WITH stock AS (
        SELECT v.tenant_id, w.id AS warehouse_id, v.id AS variant_id, 1000000 AS quantity
        FROM product_variants v JOIN warehouses w USING (tenant_id) WHERE v.tenant_id = ${id}::uuid
      ), balances AS (
        INSERT INTO inventory_balances (id, tenant_id, warehouse_id, variant_id, on_hand, updated_at)
        SELECT gen_random_uuid(), tenant_id, warehouse_id, variant_id, quantity, now() FROM stock
      )
      INSERT INTO inventory_movements (id, tenant_id, warehouse_id, variant_id, type, quantity, balance_after)
      SELECT gen_random_uuid(), tenant_id, warehouse_id, variant_id, 'ADJUSTMENT_IN', quantity, quantity FROM stock`;
    return id;
  }

  try {
    const tenantId = await business(SHOP.slug, SHOP.products);
    for (let i = 1; i <= OTHERS.count; i++) await business(`other-${i}`, OTHERS.products);

    const [branch, warehouse, role] = await Promise.all([
      prisma.branch.findFirstOrThrow({ where: { tenantId } }),
      prisma.warehouse.findFirstOrThrow({ where: { tenantId } }),
      prisma.role.findFirstOrThrow({ where: { tenantId, name: 'Cashier' } }),
    ]);
    const cashiers = await prisma.user.createManyAndReturn({
      data: Array.from({ length: CASHIERS }, (_, i) => ({
        email: `cashier-${i + 1}@load.test`,
        name: `Cashier ${i + 1}`,
        passwordHash,
      })),
    });
    const members = await prisma.tenantMembership.createManyAndReturn({
      data: cashiers.map((u) => ({ tenantId, userId: u.id })),
    });
    await prisma.membershipRole.createMany({
      data: members.map((m) => ({ tenantId, membershipId: m.id, roleId: role.id })),
    });
    await prisma.membershipBranch.createMany({
      data: members.map((m) => ({ tenantId, membershipId: m.id, branchId: branch.id })),
    });
    await prisma.posTerminal.createMany({
      data: cashiers.map((_, i) => ({
        tenantId,
        warehouseId: warehouse.id,
        name: `Till ${i + 1}`,
        code: `T${i + 1}`,
      })),
    });

    await prisma.onlineStoreSettings.create({
      data: {
        tenantId,
        warehouseId: warehouse.id,
        currency: 'BDT',
        acceptsOrders: true,
        deliveryFee: 60,
      },
    });
    await prisma.customer.createMany({
      data: Array.from({ length: CUSTOMERS }, (_, i) => ({
        tenantId,
        email: `customer-${i + 1}@load.test`,
        name: `Customer ${i + 1}`,
        passwordHash,
      })),
    });
    // Otherwise PostgreSQL does it during the test, and plans the first queries for empty tables.
    await prisma.$executeRaw`VACUUM ANALYZE`;
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
