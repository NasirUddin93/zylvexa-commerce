import { z } from 'zod';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const csv = z.string().transform((v) =>
  v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

/**
 * Environment contract. The process refuses to start when configuration is invalid,
 * so misconfiguration fails fast at deploy time instead of at request time.
 *
 * `bool` and `csv` transform text, so their fallbacks use `.prefault()`, which is parsed like real
 * input. In Zod 4 `.default()` would skip the transform.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  /** Where Prometheus reads the metrics of the worker. */
  WORKER_METRICS_PORT: z.coerce.number().int().positive().default(9464),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  CORS_ORIGINS: csv.prefault(''),
  APP_PUBLIC_URL: z.string().url().default('http://localhost:3100'),
  SWAGGER_ENABLED: bool.prefault('false'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: bool.prefault('false'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  AUTH_MAX_FAILED_LOGINS: z.coerce.number().int().min(3).max(20).default(5),
  AUTH_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  COOKIE_SECURE: bool.prefault('true'),

  THROTTLE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(120),
  AUTH_THROTTLE_LIMIT: z.coerce.number().int().positive().default(10),

  STOREFRONT_ROOT_DOMAIN: z.string().min(1).default('localhost'),

  /** Where payment providers reach this API from the internet. */
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  /**
   * Encrypts the merchant passwords and courier keys of the businesses. Without it nobody can pay
   * online, except in development, where a key is made from JWT_ACCESS_SECRET.
   */
  CREDENTIALS_ENCRYPTION_KEY: z
    .string()
    .refine((v) => v === '' || Buffer.from(v, 'base64').length === 32, {
      message: 'CREDENTIALS_ENCRYPTION_KEY must be 32 bytes in base64',
    })
    .default(''),
  /** The provider's test system. Point it at a fake one to work offline. */
  SSLCOMMERZ_SANDBOX_URL: z.string().url().default('https://sandbox.sslcommerz.com'),
  /** The platform's own SSLCommerz store, on which businesses pay for their subscription. */
  BILLING_SSLCOMMERZ_STORE_ID: z.string().default(''),
  BILLING_SSLCOMMERZ_PASSWORD: z.string().default(''),
  /** False: the sandbox, in which no real money moves. */
  BILLING_SSLCOMMERZ_LIVE: bool.prefault('false'),
  /** How to pay another way, such as a bank account. Owners see it next to an open invoice. */
  BILLING_INSTRUCTIONS: z.string().max(500).default(''),
  STEADFAST_API_URL: z.string().url().default('https://portal.packzy.com/api/v1'),

  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().default('Zylvexa Commerce <no-reply@zylvexa.local>'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production') {
    if (env.JWT_ACCESS_SECRET.startsWith('change-me')) {
      throw new Error('JWT_ACCESS_SECRET must be replaced in production');
    }
    // HTTPS means a real server. Without it, it is the full stack on a developer's computer.
    if (env.APP_PUBLIC_URL.startsWith('https:')) {
      if (!env.COOKIE_SECURE)
        throw new Error('COOKIE_SECURE must be true when the site uses HTTPS');
      if (env.DATABASE_URL.includes(':zylvexa_dev_password@')) {
        throw new Error('POSTGRES_PASSWORD must be replaced in production');
      }
    }
  }
  return env;
}
