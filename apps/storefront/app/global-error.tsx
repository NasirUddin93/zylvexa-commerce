'use client';

import { ErrorPage } from '@/components/error-page';
import './globals.css';

/** Shown when the layout itself fails, e.g. while the API is down. */
export default function GlobalError() {
  return (
    <html lang="en">
      <body>
        <ErrorPage />
      </body>
    </html>
  );
}
