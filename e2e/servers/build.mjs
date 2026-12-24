/** Builds the API and both web apps for the browser tests, next to the normal builds. */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { WEB_ENV } from '../env.mjs';

const root = new URL('../../', import.meta.url);

function run(app, command, env = {}) {
  return new Promise((resolve, reject) => {
    const cwd = new URL(`apps/${app}/`, root);
    const child = spawn('pnpm', ['exec', ...command], {
      cwd,
      env: { ...process.env, ...env },
      stdio: 'inherit',
    });
    child.on('exit', (code) => (code ? reject(new Error(`${app} did not build`)) : resolve()));
  });
}

rmSync(new URL('apps/api/dist-e2e', root), { recursive: true, force: true });
// The web apps one after the other: a Next.js build uses a lot of memory.
await Promise.all([
  run('api', ['tsc', '-p', 'tsconfig.build.json', '--outDir', 'dist-e2e']),
  run('admin', ['next', 'build'], WEB_ENV),
]);
await run('storefront', ['next', 'build'], WEB_ENV);
