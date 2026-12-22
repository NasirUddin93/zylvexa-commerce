'use client';

import { ErrorState, LoadingState } from '@zylvexa/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { AuthCard } from '@/components/auth-card';
import { api, errorMessage } from '@/lib/api-client';

function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<'pending' | 'ok' | string>('pending');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api.auth('/auth/verify-email', { token }).then(
      () => setState('ok'),
      (err) => setState(errorMessage(err)),
    );
  }, [token]);

  if (state === 'pending') return <LoadingState label="Verifying…" />;
  if (state === 'ok')
    return (
      <p className="text-sm">
        Your email is verified.{' '}
        <Link className="underline" href="/dashboard">
          Continue
        </Link>
      </p>
    );
  return <ErrorState message={state} />;
}

export default function VerifyEmailPage() {
  return (
    <AuthCard title="Email verification">
      <Suspense>
        <Verify />
      </Suspense>
    </AuthCard>
  );
}
