import { contentSecurityPolicy, safePath } from '@zylvexa/shared-utils';

describe('safePath', () => {
  it.each(['/checkout', '/orders?page=2', '/accept-invitation?token=a%2Fb'])('keeps %s', (path) => {
    expect(safePath(path, '/home')).toBe(path);
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/x/..//evil.example',
    'javascript:alert(1)',
    'checkout',
    '',
    null,
    undefined,
    ['/checkout'],
  ])('does not leave the site for %j', (path) => {
    expect(safePath(path, '/home')).toBe('/home');
  });
});

describe('contentSecurityPolicy', () => {
  it('allows only scripts with the nonce, and eval only in development', () => {
    const policy = contentSecurityPolicy('abc', false);
    expect(policy).toContain(`script-src 'self' 'nonce-abc' 'strict-dynamic';`);
    expect(policy).not.toContain('unsafe-eval');
    expect(contentSecurityPolicy('abc', true)).toContain('unsafe-eval');
  });
});
