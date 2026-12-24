import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: 'Zylvexa Commerce', template: '%s · Zylvexa Commerce' },
  description: 'Commerce & business management for retail, wholesale and multi-branch businesses',
  robots: { index: false, follow: false },
};

/** Pages made at build time could not carry the nonce of the Content-Security-Policy. */
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
