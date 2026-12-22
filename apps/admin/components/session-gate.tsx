'use client';

import { LoadingState } from '@zylvexa/ui';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { refreshAccessToken } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

/** Restores the session from the refresh cookie on page load, or sends the user to /login. */
export function SessionGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const token = useAuthStore((s) => s.accessToken);
  const [checked, setChecked] = useState(!!token);

  useEffect(() => {
    if (token) return setChecked(true);
    void refreshAccessToken().then((t) => {
      if (!t) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      else setChecked(true);
    });
  }, [token, router, pathname]);

  if (!checked || !token) return <LoadingState label="Loading your workspace…" />;
  return <>{children}</>;
}
