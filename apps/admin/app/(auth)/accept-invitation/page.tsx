'use client';

import { Button, ErrorState, LoadingState } from '@zylvexa/ui';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AuthCard } from '@/components/auth-card';
import { api, errorMessage, refreshAccessToken } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

function Accept() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const accessToken = useAuthStore((s) => s.accessToken);
  const setTenantId = useAuthStore((s) => s.setTenantId);
  const [checking, setChecking] = useState(!accessToken);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) void refreshAccessToken().finally(() => setChecking(false));
  }, [accessToken]);

  if (checking) return <LoadingState />;
  if (!useAuthStore.getState().accessToken) {
    const next = encodeURIComponent(`/accept-invitation?token=${token}`);
    return (
      <p className="text-sm">
        Sign in (or create an account) with the email address the invitation was sent to.{' '}
        <Link className="underline" href={`/login?next=${next}`}>
          Sign in
        </Link>
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {error ? <ErrorState message={error} /> : null}
      <Button
        className="w-full"
        onClick={async () => {
          try {
            const res = await api.post<{ tenantId: string }>(
              '/invitations/accept',
              { token },
              { tenantScoped: false },
            );
            setTenantId(res.tenantId);
            router.replace('/dashboard');
          } catch (err) {
            setError(errorMessage(err));
          }
        }}
      >
        Accept invitation
      </Button>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <AuthCard title="Join a business">
      <Suspense>
        <Accept />
      </Suspense>
    </AuthCard>
  );
}
