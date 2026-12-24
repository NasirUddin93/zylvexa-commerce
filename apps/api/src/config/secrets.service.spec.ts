import { type AppConfigService } from './app-config.service';
import { SecretsService } from './secrets.service';

const JWT_ACCESS_SECRET = 'x'.repeat(40);
const service = (env: Record<string, string>) =>
  new SecretsService({
    get: (name: string) => ({ JWT_ACCESS_SECRET, CREDENTIALS_ENCRYPTION_KEY: '', ...env })[name],
  } as unknown as AppConfigService);

describe('SecretsService', () => {
  it('works in development without a key of its own', () => {
    const stored = service({ NODE_ENV: 'development' }).encrypt('password', 'tenant');
    expect(stored).not.toContain('password');
    // The worker is another process and must be able to read it.
    expect(service({ NODE_ENV: 'development' }).decrypt(stored, 'tenant')).toBe('password');
  });

  it('needs a key everywhere else', () => {
    for (const NODE_ENV of ['production', 'test']) {
      expect(service({ NODE_ENV }).unavailable).toContain('CREDENTIALS_ENCRYPTION_KEY');
      expect(() => service({ NODE_ENV }).encrypt('password', 'tenant')).toThrow();
    }
  });

  it('asks for the password again when the key has changed', () => {
    const stored = service({ NODE_ENV: 'development' }).encrypt('password', 'tenant');
    const key = Buffer.alloc(32, 1).toString('base64');
    const changed = service({ NODE_ENV: 'development', CREDENTIALS_ENCRYPTION_KEY: key });
    expect(() => changed.decrypt(stored, 'tenant')).toThrow('Enter it again');
  });
});
