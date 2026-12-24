/* eslint-disable no-console -- it reports in the terminal */
/**
 * Load tests: starts the API on a large database of its own, lets k6 use it, and checks afterwards
 * that no stock, sale or order got lost.
 *
 *   pnpm test:load                         every scenario with the expected load
 *   pnpm test:load pos --times 4           one of them with four times as much
 *   pnpm test:load products --seconds 20   shorter
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const K6_IMAGE = 'grafana/k6:2.4.0';
const SCENARIOS = ['login', 'products', 'checkout', 'pos', 'all', 'race'];
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    times: { type: 'string', default: '1' },
    seconds: { type: 'string', default: '60' },
  },
});
const scenarios = positionals.length ? positionals : SCENARIOS;
const unknown = scenarios.filter((s) => !SCENARIOS.includes(s));
if (unknown.length) throw new Error(`Unknown: ${unknown}. Choose from ${SCENARIOS.join(', ')}`);

const api = new URL('../../', import.meta.url);
const cwd = fileURLToPath(api);
const require = createRequire(new URL('package.json', api));
const results = fileURLToPath(new URL('test-results/load/', api));
const PORT = 4200;
const API_URL = `http://localhost:${PORT}`;
const LOAD_PASSWORD = 'load-tests-only-password';
const env = {
  ...process.env,
  NODE_ENV: 'production',
  DATABASE_URL:
    process.env.LOAD_DATABASE_URL ??
    'postgresql://zylvexa:zylvexa_dev_password@localhost:5433/zylvexa_load?schema=public',
  REDIS_URL: process.env.LOAD_REDIS_URL ?? 'redis://localhost:6380/13',
  API_PORT: String(PORT),
  API_PUBLIC_URL: API_URL,
  APP_PUBLIC_URL: 'http://localhost:3100',
  STOREFRONT_ROOT_DOMAIN: 'localhost',
  JWT_ACCESS_SECRET: 'load-tests-only-secret-of-more-than-32-characters',
  JWT_ACCESS_TTL_SECONDS: '3600',
  COOKIE_SECURE: 'false',
  // One computer plays all visitors, so the limits per address would stop it at once.
  THROTTLE_LIMIT: '100000000',
  AUTH_THROTTLE_LIMIT: '100000000',
  LOG_LEVEL: 'info',
  LOAD_PASSWORD,
};

const url = new URL(env.DATABASE_URL);
const name = url.pathname.slice(1);
// The database is deleted below, so a wrong setting must never point at real data.
if (!/^\w+_load$/.test(name)) throw new Error(`"${name}" must end with "_load"`);

const run = (command, args, options) =>
  execFileSync(command, args, { cwd, env, stdio: ['pipe', 'ignore', 'inherit'], ...options });
console.log('Building the API and filling the database …');
rmSync(results, { recursive: true, force: true });
mkdirSync(results, { recursive: true });
run('pnpm', ['exec', 'tsc', '-p', 'tsconfig.build.json', '--outDir', 'dist-e2e']);
const server = new URL(url);
server.pathname = '/postgres';
for (const sql of [`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`, `CREATE DATABASE "${name}"`]) {
  run('pnpm', ['exec', 'prisma', 'db', 'execute', '--stdin', '--url', server.href], { input: sql });
}
run('pnpm', ['exec', 'prisma', 'migrate', 'deploy']);
const redis = new (require('ioredis'))(env.REDIS_URL);
await redis.flushdb();
await redis.quit();
run('pnpm', ['exec', 'ts-node', 'test/load/seed.ts']);

const log = openSync(`${results}api.log`, 'w');
const child = spawn(process.execPath, ['dist-e2e/main.js'], {
  cwd,
  env,
  stdio: ['ignore', log, log],
});
process.on('exit', () => child.kill());
for (let i = 0; !(await fetch(`${API_URL}/api/health/ready`).catch(() => null))?.ok; i++) {
  if (i > 60 || child.exitCode !== null)
    throw new Error(`The API did not start: ${results}api.log`);
  await wait(500);
}

const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
const number = async (sql) => Number((await db.$queryRawUnsafe(`SELECT (${sql}) AS n`))[0].n);
const rows = async () => ({
  sales: await number('SELECT count(*) FROM pos_sales'),
  orders: await number('SELECT count(*) FROM orders'),
});
/** Seconds of processor time that the API has used. */
const cpu = async () =>
  Number(
    /^process_cpu_seconds_total (\S+)/m.exec(
      await (await fetch(`${API_URL}/api/metrics`)).text(),
    )[1],
  );

const scripts = fileURLToPath(new URL('.', import.meta.url));
function k6(scenario, seconds) {
  const vars = {
    SCENARIO: scenario,
    TIMES: values.times,
    SECONDS: seconds,
    API_URL,
    LOAD_PASSWORD,
  };
  const args = [
    ...['run', '--rm', '--network', 'host', '--user', `${process.getuid()}:${process.getgid()}`],
    ...['-v', `${scripts}:/scripts:ro`, '-v', `${results}:/results`, '-w', '/scripts', K6_IMAGE],
    ...['run', '--quiet', 'scenarios.js'],
    ...Object.entries(vars).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
  ];
  return new Promise((resolve) => {
    spawn('docker', args, { stdio: ['ignore', 'inherit', 'inherit'] }).on('exit', resolve);
  });
}

let failed = false;
const expect = (ok, text) => {
  failed ||= !ok;
  console.log(`  ${ok ? '✓' : '✗'} ${text}`);
};
console.log('Warming up …');
// The first requests after a start are slow and would hide what comes after them.
await k6('all', 15);
for (const scenario of scenarios) {
  console.log(`\n${scenario} (load × ${values.times})`);
  const before = { ...(await rows()), cpu: await cpu(), at: Date.now() };
  const code = await k6(scenario, values.seconds);
  const after = { ...(await rows()), cpu: await cpu(), at: Date.now() };
  // 99: a limit was not kept, which the table shows. Anything else is a broken script.
  if (code !== 0 && code !== 99) throw new Error(`k6 stopped with code ${code}`);
  const { metrics } = JSON.parse(readFileSync(`${results}summary.json`, 'utf8'));
  const table = {};
  for (const [id, { values: v, thresholds }] of Object.entries(metrics)) {
    const request = /^http_req_duration\{name:(.+)\}$/.exec(id)?.[1];
    if (!request) continue;
    const errors = metrics[`http_req_failed{name:${request}}`].values.rate;
    table[request] = {
      requests: v.count,
      'median ms': Math.round(v.med),
      'p95 ms': Math.round(v['p(95)']),
      'p99 ms': Math.round(v['p(99)']),
      'slowest ms': Math.round(v.max),
      'errors %': Number((errors * 100).toFixed(2)),
      limit: Object.keys(thresholds)[0],
    };
  }
  console.table(table);
  const busy = (100 * (after.cpu - before.cpu)) / ((after.at - before.at) / 1000);
  console.log(
    `  API: ${Math.round(busy)}% of one processor core, with the sign-ins before the test`,
  );
  expect(code === 0, 'fast enough, without errors');
  const dropped = metrics.dropped_iterations?.values.count ?? 0;
  expect(dropped === 0, `${dropped} visitors turned away, because too many were still waiting`);
  for (const kind of ['sales', 'orders']) {
    const confirmed = metrics[kind]?.values.count ?? 0;
    const saved = after[kind] - before[kind];
    if (confirmed || saved)
      expect(confirmed === saved, `${confirmed} ${kind} confirmed, ${saved} saved`);
  }
}

console.log('\nStock and numbers after all of it');
const none = async (text, sql) => expect((await number(sql)) === 0, text);
await none(
  'the stock of every product is the sum of its ledger',
  `SELECT count(*) FROM inventory_balances b JOIN (
     SELECT tenant_id, warehouse_id, variant_id, sum(quantity) AS total FROM inventory_movements GROUP BY 1, 2, 3
   ) m USING (tenant_id, warehouse_id, variant_id) WHERE m.total <> b.on_hand`,
);
await none(
  'every reserved piece belongs to an open order',
  `SELECT count(*) FROM inventory_balances b LEFT JOIN (
     SELECT tenant_id, warehouse_id, variant_id, sum(quantity) AS total FROM stock_reservations
     WHERE status = 'ACTIVE' GROUP BY 1, 2, 3
   ) r USING (tenant_id, warehouse_id, variant_id) WHERE coalesce(r.total, 0) <> b.reserved`,
);
await none(
  'nothing was sold that was not there',
  'SELECT count(*) FROM inventory_balances WHERE reserved > on_hand',
);
await none(
  'no receipt or order number is missing',
  `SELECT count(*) FROM tenant_counters c WHERE
     (key = 'order' AND value <> (SELECT count(*) FROM orders o WHERE o.tenant_id = c.tenant_id)) OR
     (key LIKE 'pos_sale:%' AND value <> (
       SELECT count(*) FROM pos_sales s JOIN pos_sessions p ON p.id = s.session_id
       WHERE p.terminal_id::text = substring(c.key FROM 10)))`,
);
await db.$disconnect();
process.exit(failed ? 1 : 0);
