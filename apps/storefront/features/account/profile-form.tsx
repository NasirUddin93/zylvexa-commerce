'use client';

import type { CustomerDto } from '@zylvexa/contracts';
import { Button, Field, Input } from '@zylvexa/ui';
import { FormMessage } from '@/components/form-message';
import { text, useSubmit } from '@/components/use-submit';
import { updateProfile } from './actions';

export function ProfileForm({ profile }: { profile: CustomerDto }) {
  const { result, pending, onSubmit } = useSubmit((form) =>
    updateProfile({ name: text(form, 'name'), phone: text(form, 'phone') || null }),
  );
  return (
    <form
      method="post"
      onSubmit={onSubmit}
      className="max-w-md space-y-4 rounded-lg border border-slate-200 bg-white p-5"
    >
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" value={profile.email} disabled readOnly />
      </Field>
      <Field label="Name" htmlFor="name" error={result.fields?.name}>
        <Input
          id="name"
          name="name"
          autoComplete="name"
          defaultValue={profile.name}
          required
          minLength={2}
          maxLength={120}
        />
      </Field>
      <Field label="Phone (optional)" htmlFor="phone" error={result.fields?.phone}>
        <Input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          defaultValue={profile.phone ?? ''}
          maxLength={30}
        />
      </Field>
      <FormMessage result={result} success="Saved" />
      <Button type="submit" disabled={pending}>
        Save
      </Button>
    </form>
  );
}
