'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CourierAccountDto } from '@zylvexa/contracts';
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
} from '@zylvexa/ui';
import { useState } from 'react';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

/** The business's own Steadfast account, with which parcels are booked. */
export function CourierAccountSettings() {
  const tenantId = useAuthStore((s) => s.tenantId);
  const account = useQuery({
    queryKey: ['courier-account', tenantId],
    queryFn: () => api.get<CourierAccountDto>('/courier-account'),
    // The form starts from these values, so every visit loads them again.
    gcTime: 0,
  });

  return (
    <Card className="mt-6 max-w-xl">
      <CardHeader>
        <CardTitle>Courier</CardTitle>
        <CardDescription>
          Book parcels at Steadfast from an order and follow them here. Other couriers need no
          setup: enter their tracking number in the order.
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

function AccountForm({ account }: { account: CourierAccountDto }) {
  const queryClient = useQueryClient();
  const tenantId = useAuthStore((s) => s.tenantId);
  const [hasKeys, setHasKeys] = useState(account.hasKeys);
  const [form, setForm] = useState({
    // Whoever enters keys for the first time wants to use them.
    isEnabled: account.isEnabled || !account.hasKeys,
    apiKey: '',
    secretKey: '',
  });
  const save = useMutation({
    mutationFn: (body: { isEnabled: boolean; apiKey?: string; secretKey?: string }) =>
      api.put<CourierAccountDto>('/courier-account', body),
    onSuccess: (data) => {
      setHasKeys(data.hasKeys);
      setForm({ isEnabled: data.isEnabled, apiKey: '', secretKey: '' });
      queryClient.setQueryData(['courier-account', tenantId], data);
      return queryClient.invalidateQueries({ queryKey: ['couriers'] });
    },
  });
  const submit = useSingleFlight(save.mutateAsync);
  const change = (values: Partial<typeof form>) => {
    save.reset();
    setForm({ ...form, ...values });
  };
  // One new key without the other cannot work.
  const required = !hasKeys || !!form.apiKey || !!form.secretKey;

  return (
    <form
      className="space-y-4"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        submit({
          isEnabled: form.isEnabled,
          apiKey: form.apiKey.trim() || undefined,
          secretKey: form.secretKey.trim() || undefined,
        });
      }}
    >
      {save.error ? <ErrorState message={errorMessage(save.error)} /> : null}
      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <input
          type="checkbox"
          checked={form.isEnabled}
          onChange={(e) => change({ isEnabled: e.target.checked })}
        />
        Book parcels at Steadfast
      </label>
      {(
        [
          ['apiKey', 'API key'],
          ['secretKey', 'Secret key'],
        ] as const
      ).map(([name, label]) => (
        <Field key={name} label={label} htmlFor={name}>
          <Input
            id={name}
            type="password"
            autoComplete="off"
            required={required}
            maxLength={200}
            placeholder={hasKeys ? 'Saved. Type a new one to replace it' : undefined}
            value={form[name]}
            onChange={(e) => change({ [name]: e.target.value })}
          />
        </Field>
      ))}
      <p className="text-xs text-slate-500">
        You find both keys in your Steadfast panel. Steadfast has no test mode, so every booking is
        a real parcel.
      </p>
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? 'Checking…' : 'Save changes'}
      </Button>
      {save.isSuccess ? (
        <p role="status" className="text-sm text-emerald-700">
          {form.isEnabled
            ? 'Saved. Steadfast accepts these keys, so you can book parcels from an order now.'
            : 'Saved. Booking at Steadfast is off.'}
        </p>
      ) : null}
    </form>
  );
}
