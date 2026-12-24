/** Starts the API and its worker on an empty database of their own. */
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { API_ENV } from '../env.mjs';

const api = new URL('../../apps/api/', import.meta.url);
const cwd = fileURLToPath(api);
const url = new URL(API_ENV.DATABASE_URL);
const name = url.pathname.slice(1);
// The database is deleted below, so a wrong setting must never point at real data.
if (!/^\w+_browser$/.test(name)) throw new Error(`"${name}" must end with "_browser"`);

const prisma = (args, input) =>
  execFileSync('pnpm', ['exec', 'prisma', ...args], {
    cwd,
    input,
    env: { ...process.env, ...API_ENV },
    stdio: ['pipe', 'ignore', 'inherit'],
  });
const server = new URL(url);
server.pathname = '/postgres';
for (const sql of [`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`, `CREATE DATABASE "${name}"`]) {
  prisma(['db', 'execute', '--stdin', '--url', server.href], sql);
}
prisma(['migrate', 'deploy']);

const { default: Redis } = createRequire(new URL('package.json', api))('ioredis');
const redis = new Redis(API_ENV.REDIS_URL);
await redis.flushdb();
await redis.quit();

Object.assign(process.env, API_ENV);
process.chdir(cwd);
const worker = spawn(process.execPath, ['dist-e2e/worker.js'], { stdio: 'inherit' });
// Without the worker no email arrives, so tests would wait for nothing.
worker.on('exit', () => process.exit(1));
process.on('exit', () => worker.kill());
createRequire(api)('./dist-e2e/main.js');
