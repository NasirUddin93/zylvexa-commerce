'use client';

import { Button, Field, Input } from '@zylvexa/ui';
import Link from 'next/link';
import { FormMessage } from '@/components/form-message';
import { text, useSubmit } from '@/components/use-submit';
import { useCart } from '@/features/cart/cart-store';
import { register, signIn } from './actions';

/** Sign-in or sign-up. Either one also takes over the cart that was filled as a visitor. */
export function AuthForm({ mode, next }: { mode: 'login' | 'register'; next: string }) {
  const isNew = mode === 'register';
  const { result, pending, onSubmit } = useSubmit(async (form) => {
    const items = useCart
      .getState()
      .lines.map(({ variantId, quantity }) => ({ variantId, quantity }));
    const credentials = { email: text(form, 'email'), password: String(form.get('password')) };
    const outcome = isNew
      ? await register(
          { ...credentials, name: text(form, 'name'), phone: text(form, 'phone') || undefined },
          items,
        )
      : await signIn(credentials, items);
    if (outcome.cartMerged) useCart.getState().clear();
    // A full page load, so that nothing on screen still belongs to the visitor.
    if (outcome.ok) window.location.assign(next);
    return outcome;
  });
  const busy = pending || result.ok;
  const other = `${isNew ? '/login' : '/register'}?next=${encodeURIComponent(next)}`;

  return (
    <div className="mx-auto max-w-sm space-y-4">
      <h1 className="text-2xl font-bold">{isNew ? 'Create an account' : 'Sign in'}</h1>
      {/* method: before the page is ready, the browser must not put the password in the address. */}
      <form
        method="post"
        onSubmit={onSubmit}
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
      >
        <FormMessage result={result} />
        {isNew ? (
          <Field label="Name" htmlFor="name" error={result.fields?.name}>
            <Input
              id="name"
              name="name"
              autoComplete="name"
              required
              minLength={2}
              maxLength={120}
            />
          </Field>
        ) : null}
        <Field label="Email" htmlFor="email" error={result.fields?.email}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
          />
        </Field>
        {isNew ? (
          <Field label="Phone (optional)" htmlFor="phone" error={result.fields?.phone}>
            <Input id="phone" name="phone" type="tel" autoComplete="tel" maxLength={30} />
          </Field>
        ) : null}
        <Field label="Password" htmlFor="password" error={result.fields?.password}>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={isNew ? 'new-password' : 'current-password'}
            aria-describedby={isNew ? 'password-rule' : undefined}
            required
            minLength={isNew ? 10 : undefined}
            maxLength={128}
          />
          {isNew ? (
            <p id="password-rule" className="text-xs text-slate-500">
              10 characters or more, with at least one letter and one number.
            </p>
          ) : (
            <Link href="/forgot-password" className="text-xs underline">
              Forgot your password?
            </Link>
          )}
        </Field>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Please wait…' : isNew ? 'Create account' : 'Sign in'}
        </Button>
      </form>
      <p className="text-center text-sm">
        {isNew ? 'Already have an account?' : 'New here?'}{' '}
        <Link href={other} className="underline">
          {isNew ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </div>
  );
}
