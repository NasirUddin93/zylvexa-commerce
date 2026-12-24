import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/features/account/reset-forms';

export const metadata: Metadata = { title: 'Forgot your password?', robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-sm space-y-4">
      <h1 className="text-2xl font-bold">Forgot your password?</h1>
      <ForgotPasswordForm />
    </div>
  );
}
