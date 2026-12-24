import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ResetPasswordForm } from '@/features/account/reset-forms';

export const metadata: Metadata = {
  title: 'Choose a new password',
  robots: { index: false },
  // The address of this page holds the secret of the link.
  referrer: 'no-referrer',
};

type Props = { searchParams: Promise<{ token?: string | string[] }> };

export default async function ResetPasswordPage({ searchParams }: Props) {
  const { token } = await searchParams;
  if (typeof token !== 'string' || !token) redirect('/forgot-password');
  return (
    <div className="mx-auto max-w-sm space-y-4">
      <h1 className="text-2xl font-bold">Choose a new password</h1>
      <ResetPasswordForm token={token} />
    </div>
  );
}
