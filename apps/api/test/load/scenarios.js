/* global __ENV, __VU */
/**
 * What the load tests do to the API. k6 runs this file, not Node.js; start it with run.mjs.
 * Every request has a name, and each name has a time in which 95% of its answers must arrive.
 */
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

const API = `${__ENV.API_URL}/api/v1`;
const TIMES = Number(__ENV.TIMES);
const SECONDS = Number(__ENV.SECONDS);

/** The load to carry, for all businesses together: a busy hour. `--times 2` doubles it. */
const LOGINS_PER_SECOND = 5;
const PAGES_PER_SECOND = 50;
const ORDERS_PER_SECOND = 5;
const TILLS = 50;
const SECONDS_PER_SALE = 10;

/** Milliseconds. */
const LIMITS = {
  login: { login: 500 },
  products: {
    'store list': 300,
    'store search': 500,
    'store product': 300,
    'admin list': 500,
    'admin search': 500,
  },
  checkout: { 'add to cart': 500, checkout: 1000 },
  pos: { scan: 300, sale: 500 },
  // Everybody wants the same product, so they wait for each other. Correct matters more than fast.
  race: { 'race sale': 5000, 'race checkout': 5000 },
};
LIMITS.all = { ...LIMITS.login, ...LIMITS.products, ...LIMITS.checkout, ...LIMITS.pos };

const perSecond = (name, rate) => ({
  executor: 'constant-arrival-rate',
  exec: name,
  rate: Math.round(rate * TIMES),
  duration: `${SECONDS}s`,
  preAllocatedVUs: 100,
  maxVUs: 400,
});
const flows = {
  login: perSecond('login', LOGINS_PER_SECOND),
  products: perSecond('products', PAGES_PER_SECOND),
  checkout: perSecond('checkout', ORDERS_PER_SECOND),
  pos: { executor: 'constant-vus', exec: 'pos', vus: TILLS, duration: `${SECONDS}s` },
};
const RACERS = 50;
const RACE_STOCK = 300;
const once = (name) => ({ executor: 'per-vu-iterations', exec: name, vus: RACERS, iterations: 5 });
const race = { raceTill: once('raceTill'), raceShopper: once('raceShopper') };

const scenario = __ENV.SCENARIO;
export const options = {
  scenarios: { all: flows, race }[scenario] ?? { [scenario]: flows[scenario] },
  thresholds: Object.fromEntries([
    ['checks', ['rate>0.999']],
    ...Object.entries(LIMITS[scenario]).flatMap(([name, ms]) => [
      [`http_req_duration{name:${name}}`, [`p(95)<${ms}`]],
      [`http_req_failed{name:${name}}`, ['rate<0.001']],
    ]),
  ]),
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max', 'count'],
  setupTimeout: '2m',
};

/** run.mjs compares these with the rows in the database. */
const sales = new Counter('sales');
const orders = new Counter('orders');

const uses = (...names) => names.includes(scenario);
const password = __ENV.LOAD_PASSWORD;
const json = { 'content-type': 'application/json' };
const shop = { ...json, 'x-storefront-host': 'load-shop.localhost' };
const CATALOG = 10_000;

const int = (max) => Math.floor(Math.random() * max);
/** A few products sell far more than the others: the first 1% get a fifth of all sales. */
const popular = () => 1 + Math.floor(CATALOG * Math.random() ** 3);
const key = () => `load-${__VU}-${Date.now()}-${int(1e9)}`;
const range = (count) => Array.from({ length: count }, (_, i) => i + 1);

function post(url, body, headers, name = 'setup', params = {}) {
  return http.post(`${API}${url}`, JSON.stringify(body), {
    headers: { ...headers, 'idempotency-key': key() },
    tags: { name },
    ...params,
  });
}
function data(res) {
  if (res.status >= 300) throw new Error(`${res.request.url}: ${res.status} ${res.body}`);
  return res.json('data');
}

export function setup() {
  const staff = (email) => {
    const { accessToken } = data(
      post('/auth/login', { email, password }, { ...json, 'x-client-type': 'native' }),
    );
    return { ...json, authorization: `Bearer ${accessToken}` };
  };
  const owner = staff('owner@load-shop.test');
  const [{ id }] = data(http.get(`${API}/tenants`, { headers: owner }));
  owner['x-tenant-id'] = id;
  const [warehouse] = data(http.get(`${API}/warehouses`, { headers: owner }));
  const context = { owner, warehouseId: warehouse.id };

  if (uses('pos', 'race', 'all')) {
    const terminals = data(http.get(`${API}/pos/terminals`, { headers: owner }));
    context.tills = range(TILLS).map((n) => {
      const headers = { ...staff(`cashier-${n}@load.test`), 'x-tenant-id': id };
      const open = data(http.get(`${API}/pos/sessions/current`, { headers }));
      const body = { terminalId: terminals[n - 1].id, openingCash: '1000' };
      return { headers, sessionId: (open ?? data(post('/pos/sessions', body, headers))).id };
    });
  }
  const shoppers = (from, to) =>
    range(to)
      .slice(from - 1)
      .map((n) => {
        const body = { email: `customer-${n}@load.test`, password };
        const { token } = data(post('/storefront/auth/login', body, shop));
        return { ...shop, authorization: `Bearer ${token}` };
      });
  if (uses('checkout', 'all')) context.shoppers = shoppers(1, 400);
  if (uses('checkout', 'all')) {
    // The page of a product tells the storefront the id that goes into the cart.
    context.variants = range(34).flatMap((page) =>
      data(http.get(`${API}/storefront/products?page=${page}&pageSize=60`, { headers: shop })).map(
        (p) => p.variants[0].id,
      ),
    );
  }
  if (uses('race')) {
    const sku = `RACE-${Date.now()}`;
    const variants = [{ sku, name: 'Only', price: '100' }];
    const product = { name: sku, status: 'ACTIVE', variants };
    const variantId = data(post('/products', product, owner)).variants[0].id;
    const items = [{ variantId, quantityDelta: RACE_STOCK }];
    const stock = { warehouseId: warehouse.id, reason: 'OPENING_BALANCE', items };
    data(post('/inventory/adjustments', stock, owner));
    context.raceVariant = variantId;
    // Not those of the other tests, because what is sold out stays in the cart.
    context.racers = shoppers(401, 500);
  }
  return context;
}

/** Staff signing in at the start of a shift. */
export function login() {
  const email = `cashier-${1 + int(200)}@load.test`;
  const res = post('/auth/login', { email, password }, json, 'login');
  check(res, { 'signed in': (r) => r.status === 200 });
}

/** People looking for products, most of them in the online store. */
export function products({ owner }) {
  const get = (name, path, headers) => {
    const res = http.get(`${API}${path}`, { headers, tags: { name } });
    check(res, { 'products shown': (r) => r.status === 200 });
  };
  const dice = Math.random();
  // Numbers make almost every search a new one, which the cache cannot answer.
  const search = `${['Rice', 'Soap', 'Tea', 'Lamp'][int(4)]}%20${1 + int(999)}`;
  if (dice < 0.4) get('store list', `/storefront/products?page=${1 + (popular() % 50)}`, shop);
  else if (dice < 0.7) get('store product', `/storefront/products/product-${popular()}`, shop);
  else if (dice < 0.8) get('store search', `/storefront/products?search=${search}`, shop);
  else if (dice < 0.9) get('admin list', `/products?page=${1 + int(100)}`, owner);
  else get('admin search', `/products?search=${search}`, owner);
}

const ADDRESS = {
  recipientName: 'Load Test',
  phone: '01712-345678',
  line1: 'House 12, Road 5',
  city: 'Dhaka',
  countryCode: 'BD',
};
const place = (headers, expectedTotal, name, params) =>
  post(
    '/storefront/checkout',
    { expectedTotal, paymentMethod: 'CASH_ON_DELIVERY', shippingAddress: ADDRESS },
    headers,
    name,
    params,
  );
const addToCart = (headers, variantId, name) =>
  http.put(`${API}/storefront/cart/items/${variantId}`, JSON.stringify({ quantity: 1 }), {
    headers,
    tags: { name },
  });

/** A customer who puts one to three products into the cart and orders them. */
export function checkout({ shoppers, variants }) {
  const headers = next(shoppers);
  let total;
  for (let i = 0; i <= int(3); i++) {
    const variantId = variants[Math.floor(variants.length * Math.random() ** 3)];
    const res = addToCart(headers, variantId, 'add to cart');
    if (!check(res, { 'added to cart': (r) => r.status === 200 })) return;
    total = res.json('data.total');
  }
  const res = place(headers, total, 'checkout');
  if (check(res, { ordered: (r) => r.status === 201 })) orders.add(1);
}

/** Every visitor and every till is one of its own. */
const next = (list) => list[exec.scenario.iterationInTest % list.length];
let till;

function sell(items, total, name, params) {
  const res = post(
    `/pos/sessions/${till.sessionId}/sales`,
    { expectedTotal: total, items, payments: [{ method: 'CASH', amount: total }] },
    till.headers,
    name,
    params,
  );
  if (res.status === 201) sales.add(1);
  return res;
}

/** A till: scans three products, sells them and serves the next customer. */
export function pos({ tills, warehouseId }) {
  till ??= next(tills);
  // Real cashiers do not all start in the same second.
  if (exec.vu.iterationInScenario === 0) sleep((Math.random() * SECONDS_PER_SALE) / TIMES);
  const start = Date.now();
  const lines = new Map();
  for (let i = 0; i < 3; i++) {
    const url = `${API}/pos/products?warehouseId=${warehouseId}&code=BC-${popular()}-${1 + int(2)}`;
    const res = http.get(url, { headers: till.headers, tags: { name: 'scan' } });
    if (!check(res, { scanned: (r) => r.status === 200 })) return;
    const [product] = res.json('data');
    lines.set(product.variantId, { quantity: 1 + int(3), price: Number(product.price) });
  }
  const items = [...lines].map(([variantId, { quantity }]) => ({ variantId, quantity }));
  // Whole amounts, also with the 5% tax.
  const total = [...lines.values()].reduce((sum, l) => sum + (l.price * l.quantity * 105) / 100, 0);
  const res = sell(items, String(total), 'sale');
  check(res, { sold: (r) => r.status === 201 });
  sleep(Math.max(0, SECONDS_PER_SALE / TIMES - (Date.now() - start) / 1000));
}

/** Tills and customers of the online store want more pieces of one product than there are. */
const soldOrGone = { responseCallback: http.expectedStatuses(201, 409) };
const gone = (r) => r.status === 409 && r.json('error.code') === 'INSUFFICIENT_STOCK';

export function raceTill({ tills, raceVariant }) {
  till ??= next(tills);
  const items = [{ variantId: raceVariant, quantity: 1 }];
  const res = sell(items, '100', 'race sale', soldOrGone);
  check(res, { 'sold or sold out': (r) => r.status === 201 || gone(r) });
}

export function raceShopper({ racers, raceVariant }) {
  const headers = next(racers);
  addToCart(headers, raceVariant, 'race cart');
  const res = place(headers, '160', 'race checkout', soldOrGone);
  check(res, { 'ordered or sold out': (r) => r.status === 201 || gone(r) });
  if (res.status === 201) orders.add(1);
}

export function handleSummary(summary) {
  return { '/results/summary.json': JSON.stringify(summary) };
}
