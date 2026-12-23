import 'server-only';
import type { CustomerSessionDto } from '@zylvexa/contracts';
import { cookies } from 'next/headers';
import { siteOrigin } from './seo';

/**
 * The customer's session token. Only this server reads the cookie; scripts in the browser cannot.
 * It has no Domain, so it is never sent to another store. The `__Host-` prefix also stops other
 * stores on sibling subdomains from planting one, but browsers accept it over https only.
 */
async function sessionCookie() {
  const secure = (await siteOrigin()).startsWith('https:');
  return {
    name: secure ? '__Host-customer' : 'customer',
    options: { httpOnly: true, secure, sameSite: 'lax', path: '/' } as const,
  };
}

export async function getToken(): Promise<string | undefined> {
  const { name } = await sessionCookie();
  return (await cookies()).get(name)?.value;
}

export async function startSession({ token, expiresAt }: CustomerSessionDto): Promise<void> {
  const { name, options } = await sessionCookie();
  (await cookies()).set(name, token, { ...options, expires: new Date(expiresAt) });
}

export async function endSession(): Promise<void> {
  const { name, options } = await sessionCookie();
  (await cookies()).set(name, '', { ...options, maxAge: 0 });
}
