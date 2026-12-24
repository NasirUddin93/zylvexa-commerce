const BASE = 'http://site.invalid';

/**
 * A path of this site taken from a link such as /login?next=/checkout. Anything that would lead to
 * another site, e.g. "https://evil.example", "//evil.example" or "/\evil.example", becomes `fallback`.
 */
export function safePath(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return fallback;
  try {
    const url = new URL(value, BASE);
    // "/x/..//evil.example" has the right origin, but its path would lead away again.
    if (url.origin !== BASE || url.pathname.startsWith('//')) return fallback;
    return url.pathname + url.search;
  } catch {
    return fallback;
  }
}

/**
 * Content-Security-Policy of the web apps. Only scripts with the nonce of this response run, so text
 * that slips into a page as HTML cannot act as the visitor. Images may come from any site, because
 * businesses link to their own.
 */
export function contentSecurityPolicy(nonce: string, isDevelopment: boolean): string {
  return [
    `default-src 'self'`,
    // Next.js compiles with eval and reloads through a WebSocket in development only.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? ` 'unsafe-eval'` : ''}`,
    `connect-src 'self'${isDevelopment ? ' ws: wss:' : ''}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: http: https:`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');
}
