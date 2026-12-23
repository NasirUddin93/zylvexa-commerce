import {
  auth,
  createProduct,
  createTenant,
  createTestApp,
  importTimes,
  register,
  type TestContext,
  threePages,
} from './utils';

describe('Storefront (e2e)', () => {
  let t: TestContext;
  let slug: string;

  beforeAll(async () => {
    t = await createTestApp();
    const owner = await register(t, 'store-owner');
    const tenant = await createTenant(t, owner, 'Shop Alpha');
    slug = tenant.slug;
    await createProduct(t, owner, tenant.tenantId, 'PUB-1');
    await t
      .http()
      .post('/api/v1/products')
      .set(auth(owner, tenant.tenantId))
      .send({
        name: 'Hidden draft',
        status: 'DRAFT',
        variants: [{ sku: 'DRAFT-1', name: 'x', price: '5' }],
      })
      .expect(201);
  });
  afterAll(() => t.app.close());

  const host = () => `${slug}.zylvexa.test`;

  it('resolves the tenant from its subdomain', async () => {
    const res = await t
      .http()
      .get('/api/v1/storefront/tenant')
      .set('x-storefront-host', `${host()}:3200`)
      .expect(200);
    expect(res.body.data).toMatchObject({ slug, name: 'Shop Alpha' });
  });

  it('does not resolve unknown or unverified hosts', async () => {
    await t
      .http()
      .get('/api/v1/storefront/tenant')
      .set('x-storefront-host', 'evil.example.com')
      .expect(404);
    await t
      .http()
      .get('/api/v1/storefront/tenant')
      .set('x-storefront-host', 'nope.zylvexa.test')
      .expect(404);
    await t
      .http()
      .get('/api/v1/storefront/tenant')
      .set('x-storefront-host', '<script>')
      .expect(404);
  });

  it('lists only active products and hides internal fields', async () => {
    const res = await t
      .http()
      .get('/api/v1/storefront/products')
      .set('x-storefront-host', host())
      .expect(200);
    expect(res.body.data.map((p: { name: string }) => p.name)).toEqual(['Product PUB-1']);
    const variant = res.body.data[0].variants[0];
    expect(variant).toMatchObject({ price: '100', inStock: false });
    expect(variant.costPrice).toBeUndefined();
    expect(res.body.meta).toMatchObject({ page: 1, total: 1 });
  });

  it('pages through products created at the same time without repeats or gaps', async () => {
    const { id: tenantId } = await t.prisma.tenant.findUniqueOrThrow({ where: { slug } });
    const products = await t.prisma.product.createManyAndReturn({
      data: importTimes().map((createdAt, i) => ({
        tenantId,
        name: `Imported ${i}`,
        slug: `imported-${i}`,
        status: 'ACTIVE' as const,
        createdAt,
      })),
    });
    await t.prisma.productVariant.createMany({
      data: products.map((p) => ({
        tenantId,
        productId: p.id,
        sku: p.slug,
        name: 'Standard',
        price: '10',
        currency: 'BDT',
      })),
    });
    const ids = await threePages((query) =>
      t
        .http()
        .get(`/api/v1/storefront/products?search=imported&${query}`)
        .set('x-storefront-host', host()),
    );
    expect(ids.sort()).toEqual(products.map((p) => p.id).sort());
  });

  it('returns 404 for draft products by slug', async () => {
    await t
      .http()
      .get('/api/v1/storefront/products/hidden-draft')
      .set('x-storefront-host', host())
      .expect(404);
  });

  it('exposes health and metrics endpoints', async () => {
    await t.http().get('/api/health/live').expect(200);
    const ready = await t.http().get('/api/health/ready').expect(200);
    expect(ready.body.data.checks).toMatchObject({
      database: { status: 'up' },
      redis: { status: 'up' },
    });
    const metrics = await t.http().get('/api/metrics').expect(200);
    expect(metrics.text).toContain('http_request_duration_seconds');
  });
});
