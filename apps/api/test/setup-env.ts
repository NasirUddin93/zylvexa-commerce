/** Test environment: isolated database and Redis db, generous rate limits. */
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://zylvexa:zylvexa_dev_password@localhost:5433/zylvexa_test?schema=public';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6380/1';
process.env.JWT_ACCESS_SECRET = 'test-secret-that-is-long-enough-for-hs256-signing';
process.env.LOG_LEVEL = 'silent';
process.env.THROTTLE_LIMIT = '100000';
process.env.AUTH_THROTTLE_LIMIT = '100000';
process.env.COOKIE_SECURE = 'false';
process.env.SWAGGER_ENABLED = 'false';
process.env.STOREFRONT_ROOT_DOMAIN = 'zylvexa.test';
process.env.APP_PUBLIC_URL = 'http://admin.zylvexa.test';
process.env.API_PUBLIC_URL = 'http://api.zylvexa.test';
process.env.CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SSLCOMMERZ_SANDBOX_URL = 'http://127.0.0.1:4598';
process.env.STEADFAST_API_URL = 'http://127.0.0.1:4597';
