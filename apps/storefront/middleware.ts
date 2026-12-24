import { contentSecurityPolicy } from '@zylvexa/shared-utils';
import { type NextRequest, NextResponse } from 'next/server';

/** Gives every page its own nonce. Next.js reads it from the request and puts it on its scripts. */
export function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === 'development');
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = { matcher: '/((?!api/|_next/static|_next/image).*)' };
