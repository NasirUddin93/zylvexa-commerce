'use client';

import { Button, Field, Input } from '@zylvexa/ui';
import Link from 'next/link';
import { FormMessage } from '@/components/form-message';
import { text, useSubmit } from '@/components/use-submit';
import { requestPasswordReset, resetPassword } from './actions';

const FORM = 'space-y-4 rounded-lg border border-slate-200 bg-white p-5';

/** Asks for the email with the link. */
export function ForgotPasswordForm() {
  const { result, pending, onSubmit } = useSubmit((form) =>
    requestPasswordReset(text(form, 'email')),
  );
  if (result.ok) {
    return (
      <p role="status" className={FORM}>
        If this email has an account here, you will get a link to choose a new password. The link
        works for 30 minutes. Nothing arrived? Look in your spam folder.
      </p>
    );
  }
  return (
    <form method="post" onSubmit={onSubmit} className={FORM}>
      <FormMessage result={result} />
      <p className="text-sm text-slate-600">
        Enter the email address of your account. We send you a link to choose a new password.
      </p>
      <Field label="Email" htmlFor="email" error={result.fields?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? 'Please wait…' : 'Send link'}
      </Button>
    </form>
  );
}

/** Where the link in the email leads. */
export function ResetPasswordForm({ token }: { token: string }) {
  const { result, pending, onSubmit } = useSubmit((form) =>
    resetPassword({ token, password: String(form.get('password')) }),
  );
  if (result.ok) {
    return (
      <p role="status" className={FORM}>
        Your password is changed, and all devices are signed out.{' '}
        <Link href="/login" className="underline">
          Sign in with the new password
        </Link>
      </p>
    );
  }
  return (
    <form method="post" onSubmit={onSubmit} className={FORM}>
      <FormMessage result={result} />
      <Field label="New password" htmlFor="password" error={result.fields?.password}>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          aria-describedby="password-rule"
          required
          minLength={10}
          maxLength={128}
        />
        <p id="password-rule" className="text-xs text-slate-500">
          10 characters or more, with at least one letter and one number.
        </p>
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? 'Please wait…' : 'Save new password'}
      </Button>
      <p className="text-center text-sm">
        <Link href="/forgot-password" className="underline">
          Ask for a new link
        </Link>
      </p>
    </form>
  );
}
