'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BranchDto, PERMISSIONS } from '@zylvexa/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  ErrorState,
  Input,
  LoadingState,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

export default function BranchesPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', code: '', address: '' });
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<BranchDto[]>('/branches'),
  });
  const create = useMutation({
    mutationFn: () =>
      api.post('/branches', {
        name: form.name,
        code: form.code,
        address: form.address || undefined,
      }),
    onSuccess: () => (
      setForm({ name: '', code: '', address: '' }),
      queryClient.invalidateQueries({ queryKey: ['branches'] })
    ),
  });

  return (
    <>
      <PageHeader title="Branches" description="You only see branches you have access to" />
      {can(PERMISSIONS.BRANCHES_MANAGE) ? (
        <Card className="mb-6">
          <CardContent className="pt-5">
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => (e.preventDefault(), create.mutate())}
            >
              <Input
                aria-label="Branch name"
                placeholder="Name"
                required
                className="max-w-xs"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <Input
                aria-label="Branch code"
                placeholder="Code (e.g. DHK-01)"
                required
                className="max-w-40"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
              <Input
                aria-label="Address"
                placeholder="Address"
                className="max-w-sm"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
              <Button type="submit" disabled={create.isPending}>
                Add branch
              </Button>
            </form>
            {create.error ? (
              <div className="mt-3">
                <ErrorState message={errorMessage(create.error)} />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
      <Card>
        {branches.isLoading ? (
          <LoadingState />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Code</TH>
                <TH>Address</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <TBody>
              {branches.data?.map((b) => (
                <TR key={b.id}>
                  <TD className="font-medium">{b.name}</TD>
                  <TD className="font-mono text-xs">{b.code}</TD>
                  <TD>{b.address ?? '—'}</TD>
                  <TD>
                    {b.isActive ? <Badge variant="success">Active</Badge> : <Badge>Inactive</Badge>}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
