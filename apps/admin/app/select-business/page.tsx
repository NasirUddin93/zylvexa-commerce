'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Select,
} from '@zylvexa/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { SessionGate } from '@/components/session-gate';
import { useMe } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your business name').max(160),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^([a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9]))?$/, '3-63 lowercase letters, digits or hyphens')
    .optional(),
  currency: z.enum(['BDT', 'USD', 'EUR', 'GBP', 'INR']),
});
type Values = z.infer<typeof schema>;

function SelectBusiness() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setTenantId = useAuthStore((s) => s.setTenantId);
  const { data: me, isLoading } = useMe();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { currency: 'BDT' },
  });

  const choose = (id: string) => {
    setTenantId(id);
    queryClient.invalidateQueries();
    router.replace('/dashboard');
  };

  const onCreate = handleSubmit(async (values) => {
    setError(null);
    try {
      const tenant = await api.post<{ id: string }>(
        '/tenants',
        { ...values, slug: values.slug || undefined },
        { tenantScoped: false },
      );
      choose(tenant.id);
    } catch (err) {
      setError(errorMessage(err));
    }
  });

  if (isLoading) return <LoadingState />;
  return (
    <main className="mx-auto grid max-w-3xl gap-6 p-6 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Your businesses</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {me?.tenants.length ? (
            me.tenants.map((t) => (
              <button
                key={t.id}
                onClick={() => choose(t.id)}
                className="flex w-full items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <span className="font-medium">{t.name}</span>
                <span className="text-xs text-slate-500">{t.role.join(', ')}</span>
              </button>
            ))
          ) : (
            <p className="text-sm text-slate-500">
              You are not a member of any business yet. Create one, or accept an invitation from
              your employer.
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Create a business</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={onCreate} noValidate>
            {error ? <ErrorState message={error} /> : null}
            <Field label="Business name" htmlFor="name" error={formState.errors.name?.message}>
              <Input id="name" {...register('name')} />
            </Field>
            <Field
              label="Store URL (optional)"
              htmlFor="slug"
              error={formState.errors.slug?.message}
            >
              <Input id="slug" placeholder="my-shop" {...register('slug')} />
            </Field>
            <Field label="Currency" htmlFor="currency">
              <Select id="currency" {...register('currency')}>
                {['BDT', 'USD', 'EUR', 'GBP', 'INR'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
              Create business
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

export default function SelectBusinessPage() {
  return (
    <SessionGate>
      <SelectBusiness />
    </SessionGate>
  );
}
