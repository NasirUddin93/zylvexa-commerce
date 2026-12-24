'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type TenantDomainDto } from '@zylvexa/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  LoadingState,
} from '@zylvexa/ui';
import { useState } from 'react';
import { Detail } from '@/components/detail';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, ApiClientError, errorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

const PATH = '/tenants/current/domains';

/** The business's own web addresses for its online store. */
export function DomainSettings({ storeHost }: { storeHost: string }) {
  const queryClient = useQueryClient();
  const tenantId = useAuthStore((s) => s.tenantId);
  const queryKey = ['domains', tenantId];
  const [domain, setDomain] = useState('');
  const domains = useQuery({ queryKey, queryFn: () => api.get<TenantDomainDto[]>(PATH) });
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const add = useMutation({
    mutationFn: (_: void) => api.post(PATH, { domain: domain.trim() }),
    onSuccess: () => {
      setDomain('');
      return refresh();
    },
  });
  const verify = useMutation({
    mutationFn: (id: string) => api.post(`${PATH}/${id}/verify`),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`${PATH}/${id}`),
    onSuccess: refresh,
  });
  const submit = useSingleFlight(add.mutateAsync);

  return (
    <Card className="mt-6 max-w-xl">
      <CardHeader>
        <CardTitle>Your own domain</CardTitle>
        <CardDescription>
          Open the online store at an address such as www.example.com. {storeHost} keeps working.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {domains.isLoading ? <LoadingState /> : null}
        {domains.error ? <ErrorState message={errorMessage(domains.error)} /> : null}
        {remove.error ? <ErrorState message={errorMessage(remove.error)} /> : null}
        {domains.data?.map((d) => (
          <div key={d.id} className="space-y-3 rounded-md border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{d.domain}</span>
              {d.verifiedAt ? (
                <Badge variant="success">Verified</Badge>
              ) : (
                <Badge variant="warning">Not verified</Badge>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                disabled={remove.isPending}
                aria-label={`Remove ${d.domain}`}
                onClick={() => {
                  const text = `Remove ${d.domain}? The online store can no longer be opened there. ${storeHost} keeps working.`;
                  if (window.confirm(text)) remove.mutate(d.id);
                }}
              >
                Remove
              </Button>
            </div>
            {d.verifiedAt ? null : (
              <>
                <p className="text-sm text-slate-600">
                  Show that the domain is yours: add this record where you manage its DNS, then
                  check it. New records can take a few hours to appear.
                </p>
                <dl className="space-y-2 break-all font-mono text-xs">
                  <Detail label="Type">TXT</Detail>
                  <Detail label="Name">_zylvexa.{d.domain}</Detail>
                  <Detail label="Value">zylvexa-verify={d.verificationToken}</Detail>
                </dl>
                {verify.error && verify.variables === d.id ? (
                  <ErrorState message={errorMessage(verify.error)} />
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={verify.isPending}
                  onClick={() => verify.mutate(d.id)}
                >
                  {verify.isPending && verify.variables === d.id ? 'Checking…' : 'Check record'}
                </Button>
              </>
            )}
          </div>
        ))}
        {add.error ? (
          <ErrorState
            message={
              add.error instanceof ApiClientError && add.error.code === 'CONFLICT'
                ? 'This domain has already been added, by you or by another business'
                : errorMessage(add.error)
            }
          />
        ) : null}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Input
            aria-label="Domain"
            placeholder="www.example.com"
            required
            maxLength={253}
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
          />
          <Button type="submit" variant="outline" className="shrink-0" disabled={add.isPending}>
            Add domain
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
