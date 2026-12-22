'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BranchDto, PERMISSIONS, type WarehouseDto } from '@zylvexa/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  ErrorState,
  Input,
  LoadingState,
  Select,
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

export default function WarehousesPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ branchId: '', name: '', code: '' });
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<BranchDto[]>('/branches'),
  });
  const create = useMutation({
    mutationFn: () => api.post('/warehouses', form),
    onSuccess: () => (
      setForm({ branchId: '', name: '', code: '' }),
      queryClient.invalidateQueries({ queryKey: ['warehouses'] })
    ),
  });
  const branchName = new Map(branches.data?.map((b) => [b.id, b.name]));

  return (
    <>
      <PageHeader title="Warehouses" />
      {can(PERMISSIONS.WAREHOUSES_MANAGE) ? (
        <Card className="mb-6">
          <CardContent className="pt-5">
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => (e.preventDefault(), create.mutate())}
            >
              <Select
                aria-label="Branch"
                required
                className="max-w-xs"
                value={form.branchId}
                onChange={(e) => setForm({ ...form, branchId: e.target.value })}
              >
                <option value="">Branch…</option>
                {branches.data?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
              <Input
                aria-label="Warehouse name"
                placeholder="Name"
                required
                className="max-w-xs"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <Input
                aria-label="Warehouse code"
                placeholder="Code"
                required
                className="max-w-40"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
              <Button type="submit" disabled={create.isPending}>
                Add warehouse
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
        {warehouses.isLoading ? (
          <LoadingState />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Code</TH>
                <TH>Branch</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <TBody>
              {warehouses.data?.map((w) => (
                <TR key={w.id}>
                  <TD className="font-medium">{w.name}</TD>
                  <TD className="font-mono text-xs">{w.code}</TD>
                  <TD>{branchName.get(w.branchId) ?? '—'}</TD>
                  <TD>
                    {w.isActive ? <Badge variant="success">Active</Badge> : <Badge>Inactive</Badge>}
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
