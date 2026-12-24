'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@zylvexa/contracts';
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
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { DomainSettings } from '@/features/settings/domains';
import { OnlineStoreSettings } from '@/features/settings/online-store';
import { CourierAccountSettings } from '@/features/settings/courier-account';
import { PaymentAccountSettings } from '@/features/settings/payment-account';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

interface TenantDto {
  id: string;
  name: string;
  slug: string;
  currency: string;
  timezone: string;
}

export default function SettingsPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const tenant = useQuery({
    queryKey: ['tenant'],
    queryFn: () => api.get<TenantDto>('/tenants/current'),
  });
  const [form, setForm] = useState({ name: '', timezone: '' });
  useEffect(() => {
    if (tenant.data) setForm({ name: tenant.data.name, timezone: tenant.data.timezone });
  }, [tenant.data]);
  const save = useMutation({
    mutationFn: () => api.patch('/tenants/current', form),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  if (tenant.isLoading) return <LoadingState />;
  const storeHost =
    typeof window !== 'undefined'
      ? `${tenant.data?.slug}.${process.env.NEXT_PUBLIC_STOREFRONT_ROOT_DOMAIN ?? 'localhost'}`
      : '';
  return (
    <>
      <PageHeader title="Settings" />
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Business profile</CardTitle>
          <CardDescription>
            Store URL: <code>{storeHost}</code> · Currency: {tenant.data?.currency} (fixed after
            creation)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
            {save.error ? <ErrorState message={errorMessage(save.error)} /> : null}
            <Field label="Business name" htmlFor="name">
              <Input
                id="name"
                disabled={!can(PERMISSIONS.TENANT_MANAGE)}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Time zone" htmlFor="timezone">
              <Input
                id="timezone"
                disabled={!can(PERMISSIONS.TENANT_MANAGE)}
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              />
            </Field>
            {can(PERMISSIONS.TENANT_MANAGE) ? (
              <Button type="submit" disabled={save.isPending}>
                {save.isSuccess ? 'Saved' : 'Save changes'}
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>
      {can(PERMISSIONS.TENANT_MANAGE) ? (
        <>
          <OnlineStoreSettings />
          <DomainSettings storeHost={storeHost} />
          <PaymentAccountSettings />
          <CourierAccountSettings />
        </>
      ) : null}
    </>
  );
}
