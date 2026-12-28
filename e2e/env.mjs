/** Ports, addresses and settings of the browser tests. They never touch the development data. */
export const PORTS = {
  api: 4100,
  admin: 3110,
  store: 3210,
  payments: 4610,
  smtp: 4620,
  mailbox: 4621,
  workerMetrics: 4630,
};
export const API_URL = `http://localhost:${PORTS.api}`;
export const ADMIN_URL = `http://localhost:${PORTS.admin}`;
export const PAYMENTS_URL = `http://localhost:${PORTS.payments}`;
export const MAILBOX_URL = `http://localhost:${PORTS.mailbox}`;

/** Next.js writes the address of the API into the build, so the build needs this too. */
export const WEB_ENV = {
  API_INTERNAL_URL: API_URL,
  NEXT_DIST_DIR: '.next-e2e',
  NEXT_TELEMETRY_DISABLED: '1',
};

export const API_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL:
    process.env.E2E_DATABASE_URL ??
    'postgresql://zylvexa:zylvexa_dev_password@localhost:5433/zylvexa_browser?schema=public',
  REDIS_URL: process.env.E2E_REDIS_URL ?? 'redis://localhost:6380/14',
  API_PORT: String(PORTS.api),
  WORKER_METRICS_PORT: String(PORTS.workerMetrics),
  API_PUBLIC_URL: API_URL,
  APP_PUBLIC_URL: ADMIN_URL,
  CORS_ORIGINS: '',
  COOKIE_SECURE: 'false',
  TRUST_PROXY: 'false',
  STOREFRONT_ROOT_DOMAIN: 'localhost',
  JWT_ACCESS_SECRET: 'browser-tests-only-secret-of-more-than-32-characters',
  CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  SSLCOMMERZ_SANDBOX_URL: PAYMENTS_URL,
  // The platform's own account at the fake payment page, for subscriptions.
  BILLING_SSLCOMMERZ_STORE_ID: 'teststore',
  BILLING_SSLCOMMERZ_PASSWORD: 'testpass',
  STEADFAST_API_URL: 'http://localhost:9',
  SMTP_HOST: 'localhost',
  SMTP_PORT: String(PORTS.smtp),
  THROTTLE_LIMIT: '100000',
  AUTH_THROTTLE_LIMIT: '100000',
  LOG_LEVEL: 'error',
};
