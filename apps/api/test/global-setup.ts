import { execSync } from 'node:child_process';
import { join } from 'node:path';

/** Applies migrations to the test database once before the suite. */
export default function globalSetup(): void {
  const url =
    process.env.TEST_DATABASE_URL ??
    'postgresql://zylvexa:zylvexa_dev_password@localhost:5433/zylvexa_test?schema=public';
  execSync('npx prisma migrate deploy', {
    cwd: join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
