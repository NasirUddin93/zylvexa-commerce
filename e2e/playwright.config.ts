import { defineConfig, devices } from '@playwright/test';
import { ADMIN_URL, API_URL, PORTS, WEB_ENV } from './env.mjs';

const CI = !!process.env.CI;

/** Runs production builds of the real apps on their own ports, database and fake payment page. */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    ...devices['Desktop Chrome'],
    // The installed Chrome, so that nobody has to download another browser.
    channel: CI ? undefined : 'chrome',
    baseURL: ADMIN_URL,
    timezoneId: 'Asia/Dhaka',
    // A button that never appears should fail at once, not after the whole minute.
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'pnpm --filter @zylvexa/api dev:fake-payments',
      env: { FAKE_PAYMENTS_PORT: String(PORTS.payments) },
      port: PORTS.payments,
    },
    { command: 'node servers/mail.mjs', port: PORTS.mailbox },
    { command: 'node servers/api.mjs', url: `${API_URL}/api/health/ready`, timeout: 90_000 },
    {
      command: `pnpm --filter @zylvexa/admin exec next start --port ${PORTS.admin}`,
      env: WEB_ENV,
      port: PORTS.admin,
    },
    {
      command: `pnpm --filter @zylvexa/storefront exec next start --port ${PORTS.store}`,
      env: WEB_ENV,
      port: PORTS.store,
    },
  ],
});
