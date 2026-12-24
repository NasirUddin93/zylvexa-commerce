'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type PaymentAccountDto } from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Select,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

interface AccountInput {
  isEnabled: boolean;
  isLive: boolean;
  merchantId: string;
  secret?: string;
}

/** The business's own SSLCommerz account, on which customers pay online. */
export function PaymentAccountSettings() {
  const tenantId = useAuthStore((s) => s.tenantId);
  const account = useQuery({
    queryKey: ['payment-account', tenantId],
    queryFn: () => api.get<PaymentAccountDto>('/payment-account'),
    // The form starts from these values, so every visit loads them again.
    gcTime: 0,
  });

  return (
    <Card className="mt-6 max-w-xl">
      <CardHeader>
        <CardTitle>Online payments</CardTitle>
        <CardDescription>
          Customers pay with SSLCommerz: cards, mobile banking and internet banking. The money goes
          straight to your own SSLCommerz account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {account.error ? (
          <ErrorState message={errorMessage(account.error)} />
        ) : !account.data ? (
          <LoadingState />
        ) : account.data.unavailable ? (
          <p className="text-sm text-slate-600">{account.data.unavailable}.</p>
        ) : (
          <AccountForm key={tenantId} account={account.data} />
        )}
      </CardContent>
    </Card>
  );
}

function AccountForm({ account }: { account: PaymentAccountDto }) {
  const queryClient = useQueryClient();
  const tenantId = useAuthStore((s) => s.tenantId);
  const [saved, setSaved] = useState(account);
  const [form, setForm] = useState({
    // Whoever enters an account for the first time wants to use it.
    isEnabled: account.isEnabled || !account.hasSecret,
    isLive: account.isLive,
    merchantId: account.merchantId,
    secret: '',
  });
  const save = useMutation({
    mutationFn: (body: AccountInput) => api.put<PaymentAccountDto>('/payment-account', body),
    onSuccess: (data) => {
      setSaved(data);
      setForm((f) => ({ ...f, secret: '' }));
      queryClient.setQueryData(['payment-account', tenantId], data);
    },
  });
  const submit = useSingleFlight(save.mutateAsync);
  const change = (values: Partial<typeof form>) => {
    save.reset();
    setForm({ ...form, ...values });
  };
  const keepsPassword =
    saved.hasSecret && saved.isLive === form.isLive && saved.merchantId === form.merchantId.trim();

  return (
    <form
      className="space-y-4"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        submit({ ...form, secret: form.secret || undefined });
      }}
    >
      {save.error ? <ErrorState message={errorMessage(save.error)} /> : null}
      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <input
          type="checkbox"
          checked={form.isEnabled}
          onChange={(e) => change({ isEnabled: e.target.checked })}
        />
        Customers can pay online
      </label>
      <Field label="Mode" htmlFor="paymentMode">
        <Select
          id="paymentMode"
          value={form.isLive ? 'live' : 'test'}
          onChange={(e) => change({ isLive: e.target.value === 'live' })}
        >
          <option value="test">Test (SSLCommerz sandbox)</option>
          <option value="live">Live (real money)</option>
        </Select>
      </Field>
      {form.isEnabled && !form.isLive ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          In test mode you receive no money, but anyone can order in your store with test cards. Do
          not ship orders that are marked as test.
        </p>
      ) : null}
      <Field label="Store ID" htmlFor="merchantId">
        <Input
          id="merchantId"
          required
          maxLength={100}
          value={form.merchantId}
          onChange={(e) => change({ merchantId: e.target.value })}
        />
      </Field>
      <Field label="Store password (API password)" htmlFor="merchantSecret">
        <Input
          id="merchantSecret"
          type="password"
          // Not the sign-in password, so the browser must not fill it in or offer to save it.
          autoComplete="new-password"
          required={!keepsPassword}
          maxLength={200}
          placeholder={keepsPassword ? 'Saved. Type to replace it' : ''}
          value={form.secret}
          onChange={(e) => change({ secret: e.target.value })}
        />
      </Field>
      <p className="text-xs text-slate-500">
        Test and live accounts have different IDs and passwords. Refunds and checks of earlier
        payments need the account they were paid on. The store may take a minute to show changes.
      </p>
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? 'Checking…' : 'Save changes'}
      </Button>
      {save.isSuccess ? (
        <p role="status" className="text-sm text-emerald-700">
          {saved.isEnabled
            ? 'Saved. SSLCommerz accepts this account, so customers can pay online now.'
            : 'Saved. Online payment is off.'}
        </p>
      ) : null}
    </form>
  );
}
