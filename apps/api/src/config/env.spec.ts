import { validateEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'x'.repeat(40),
};

describe('environment validation', () => {
  it('applies defaults and parses lists/booleans', () => {
    const env = validateEnv({
      ...base,
      CORS_ORIGINS: 'http://a.test, http://b.test',
      SWAGGER_ENABLED: 'true',
    });
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
    expect(env.SWAGGER_ENABLED).toBe(true);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
  });

  it('parses the fallbacks of list and boolean variables', () => {
    const env = validateEnv(base);
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.COOKIE_SECURE).toBe(true);
  });

  it('rejects weak secrets and missing urls', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => validateEnv({ JWT_ACCESS_SECRET: 'x'.repeat(40) })).toThrow(/DATABASE_URL/);
  });

  it('refuses placeholder secrets in production', () => {
    expect(() =>
      validateEnv({
        ...base,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'change-me-access-secret-at-least-32-characters-long',
      }),
    ).toThrow(/must be replaced/);
  });

  it('refuses development settings on a real server', () => {
    const server = {
      ...base,
      NODE_ENV: 'production',
      APP_PUBLIC_URL: 'https://admin.example.com',
      COOKIE_SECURE: 'true',
    };
    expect(validateEnv(server).COOKIE_SECURE).toBe(true);
    expect(() => validateEnv({ ...server, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
    expect(() =>
      validateEnv({ ...server, DATABASE_URL: 'postgresql://z:zylvexa_dev_password@db:5432/z' }),
    ).toThrow(/POSTGRES_PASSWORD/);
  });
});
