const BASE = 'http://store.invalid';

/**
 * A path of this store taken from a link such as /login?next=/checkout. Anything that would lead to
 * another site, e.g. "https://evil.example" or "//evil.example", becomes the account page.
 */
export function safePath(value: string | string[] | undefined): string {
  const fallback = '/account';
  if (typeof value !== 'string' || !URL.canParse(value, BASE)) return fallback;
  const url = new URL(value, BASE);
  return url.origin === BASE && value.startsWith('/') ? url.pathname + url.search : fallback;
}
