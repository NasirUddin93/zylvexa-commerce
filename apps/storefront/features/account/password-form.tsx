'use client';

import { Button, Field, Input } from '@zylvexa/ui';
import { FormMessage } from '@/components/form-message';
import { useSubmit } from '@/components/use-submit';
import { changePassword } from './actions';

export function PasswordForm() {
  const { result, pending, onSubmit } = useSubmit(async (form, element) => {
    const outcome = await changePassword({
      currentPassword: String(form.get('currentPassword')),
      newPassword: String(form.get('newPassword')),
    });
    if (outcome.ok) element.reset();
    return outcome;
  });
  return (
    <form
      method="post"
      onSubmit={onSubmit}
      className="max-w-md space-y-4 rounded-lg border border-slate-200 bg-white p-5"
    >
      <h2 className="font-semibold">Change password</h2>
      <Field label="Current password" htmlFor="currentPassword">
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
        />
      </Field>
      <Field label="New password" htmlFor="newPassword" error={result.fields?.newPassword}>
        <Input
          id="newPassword"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          aria-describedby="new-password-rule"
          required
          minLength={10}
          maxLength={128}
        />
        <p id="new-password-rule" className="text-xs text-slate-500">
          10 characters or more, with at least one letter and one number.
        </p>
      </Field>
      <FormMessage result={result} success="Password changed. Other devices were signed out." />
      <Button type="submit" disabled={pending}>
        Change password
      </Button>
    </form>
  );
}
