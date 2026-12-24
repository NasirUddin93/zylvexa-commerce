import { type APIRequestContext, expect, type Page, test as base } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { API_URL, MAILBOX_URL, PORTS } from './env.mjs';

export const PASSWORD = 'Corr3ct-Horse-Battery';
/** Names of businesses must differ, because the address of a store is made from its name. */
export const uniqueName = (name: string) => `${name} ${randomUUID().slice(0, 8)}`;
export const newEmail = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;

interface Product {
  name: string;
  sku: string;
  price: string;
  stock: number;
}

/** A business with an open online store, made through the API so that tests start quickly. */
export class Shop {
  readonly owner = newEmail('owner');
  readonly name = uniqueName('Shop');
  slug = '';
  private token = '';
  private tenantId = '';
  private warehouseId = '';

  constructor(private readonly request: APIRequestContext) {}

  /** Address of the storefront. */
  get url(): string {
    return `http://${this.slug}.localhost:${PORTS.store}`;
  }

  async call<T>(method: string, path: string, data?: object): Promise<T> {
    const res = await this.request.fetch(`${API_URL}/api/v1${path}`, {
      method,
      data,
      headers: {
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        ...(this.tenantId ? { 'x-tenant-id': this.tenantId } : {}),
        'idempotency-key': randomUUID(),
      },
    });
    const body = await res.json();
    if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()} ${JSON.stringify(body)}`);
    return body.data as T;
  }

  async open(): Promise<this> {
    const account = { email: this.owner, password: PASSWORD, name: 'Olivia Owner' };
    this.token = (
      await this.call<{ accessToken: string }>('POST', '/auth/register', account)
    ).accessToken;
    const tenant = await this.call<{ id: string; slug: string }>('POST', '/tenants', {
      name: this.name,
    });
    this.tenantId = tenant.id;
    this.slug = tenant.slug;
    this.warehouseId = (await this.call<{ id: string }[]>('GET', '/warehouses'))[0].id;
    await this.call('PUT', '/online-store', {
      acceptsOrders: true,
      warehouseId: this.warehouseId,
      deliveryFee: '60',
      returnDays: 7,
    });
    return this;
  }

  /** Adds a product and returns the id of its only variant. */
  async addProduct({ name, sku, price, stock }: Product): Promise<string> {
    const product = await this.call<{ variants: { id: string }[] }>('POST', '/products', {
      name,
      status: 'ACTIVE',
      variants: [{ sku, name: 'Default', price }],
    });
    const variantId = product.variants[0].id;
    await this.call('POST', '/inventory/adjustments', {
      warehouseId: this.warehouseId,
      reason: 'OPENING_BALANCE',
      items: [{ variantId, quantityDelta: stock }],
    });
    return variantId;
  }

  async stock(variantId: string): Promise<{ onHand: number; reserved: number }> {
    const [balance] = await this.call<{ onHand: number; reserved: number }[]>(
      'GET',
      `/inventory/balances?variantId=${variantId}`,
    );
    return { onHand: balance.onHand, reserved: balance.reserved };
  }

  /** Takes a cash-on-delivery order through every step up to the collected cash. */
  async deliver(orderId: string): Promise<void> {
    const steps = ['CONFIRMED', 'PROCESSING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERED'];
    for (const status of steps) await this.call('POST', `/orders/${orderId}/status`, { status });
    await this.call('POST', `/orders/${orderId}/payments`, {});
  }

  addTerminal(): Promise<unknown> {
    const { warehouseId } = this;
    return this.call('POST', '/pos/terminals', { warehouseId, name: 'Front counter', code: 'T1' });
  }

  /** Takes online payments with the fake payment page. */
  acceptOnlinePayments(): Promise<unknown> {
    return this.call('PUT', '/payment-account', {
      isEnabled: true,
      isLive: false,
      merchantId: 'teststore',
      secret: 'testpass',
    });
  }
}

export const test = base.extend<{ shop: Shop; noPageErrors: void }>({
  shop: async ({ request }, use) => {
    await use(await new Shop(request).open());
  },
  /** Every test fails on a crash in a page, or on a script that our own security policy blocks. */
  noPageErrors: [
    async ({ context }, use) => {
      const errors: string[] = [];
      context.on('weberror', (e) => errors.push(e.error().message));
      context.on('console', (message) => {
        const text = message.text();
        if (message.type() === 'error' && /Content Security Policy|hydrat/i.test(text)) {
          errors.push(text);
        }
      });
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Signs in to the admin and waits for the overview. */
export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /^Welcome/ })).toBeVisible();
}

/** Makes a customer account at the store. The browser ends up on `next`. */
export async function signUpAsCustomer(page: Page, shop: Shop, next = '/account') {
  await page.goto(`${shop.url}/register?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Name').fill('Rahim Uddin');
  await page.getByLabel('Email').fill(newEmail('shopper'));
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(`${shop.url}${next}`);
}

/** The link in the email that matches `pattern`. The worker sends emails a moment later. */
export async function linkFromEmail(
  request: APIRequestContext,
  to: string,
  pattern: RegExp,
): Promise<string> {
  let link = '';
  await expect(async () => {
    const res = await request.get(MAILBOX_URL, { params: { to } });
    const texts = (await res.json()) as string[];
    link = texts.map((text) => pattern.exec(text)?.[0]).find(Boolean) ?? '';
    expect(link).not.toBe('');
  }).toPass({ timeout: 20_000 });
  return link;
}

/** Signs up a customer, puts one product into the cart and opens the checkout with an address. */
export async function goToCheckout(page: Page, shop: Shop, product: string): Promise<void> {
  await signUpAsCustomer(page, shop, '/products');
  await page.getByRole('link', { name: new RegExp(product) }).click();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('button', { name: /Added to cart/ })).toBeVisible();
  await page.goto(`${shop.url}/checkout`);
  await fillAddress(page);
}

export async function fillAddress(page: Page): Promise<void> {
  await page.getByLabel('Recipient').fill('Rahim Uddin');
  await page.getByLabel('Phone').fill('01712345678');
  await page.getByLabel('Address', { exact: true }).fill('House 5, Road 3');
  await page.getByLabel('City').fill('Dhaka');
  await page.getByLabel('Country').selectOption('BD');
}
