'use client';

import { Button, ErrorState, Field, Input } from '@zylvexa/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AuthCard } from '@/components/auth-card';
import { api, errorMessage } from '@/lib/api-client';

function ResetForm() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (done)
    return (
      <p className="text-sm">
        Password updated.{' '}
        <Link className="underline" href="/login">
          Sign in
        </Link>{' '}
        with your new password.
      </p>
    );
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await api.auth('/auth/reset-password', { token, password });
          setDone(true);
        } catch (err) {
          setError(errorMessage(err));
        }
      }}
    >
      {error ? <ErrorState message={error} /> : null}
      <Field label="New password" htmlFor="password">
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <Button type="submit" className="w-full" disabled={!token}>
        Set new password
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password" description="All your sessions will be signed out.">
      <Suspense>
        <ResetForm />
      </Suspense>
    </AuthCard>
  );
}
