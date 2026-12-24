'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BranchDto, type WarehouseDto } from '@zylvexa/contracts';
import { Field, Input, Select } from '@zylvexa/ui';
import { useState } from 'react';
import { FormCard } from '@/components/form-card';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api } from '@/lib/api-client';
import { changesFrom } from '@/lib/changes';

/** Creates a warehouse, or edits the one passed in. A warehouse stays in its branch. */
export function WarehouseForm({
  warehouse,
  onDone,
}: {
  warehouse?: WarehouseDto;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<BranchDto[]>('/branches'),
  });
  const [branchId, setBranchId] = useState(warehouse?.branchId ?? '');
  const [saved] = useState({ name: warehouse?.name ?? '', code: warehouse?.code ?? '' });
  const [form, setForm] = useState(saved);
  const save = useMutation({
    mutationFn: (_: void) =>
      warehouse
        ? api.patch(`/warehouses/${warehouse.id}`, changesFrom(saved, form))
        : api.post('/warehouses', { branchId, ...form }),
    onSuccess: async () => {
      // Stock is listed with the names of warehouses.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['warehouses'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      ]);
      onDone();
    },
  });
  const submit = useSingleFlight(save.mutateAsync);

  return (
    <FormCard
      title={warehouse ? `Edit ${warehouse.name}` : 'New warehouse'}
      error={save.error}
      duplicate="Another warehouse already uses this code"
      submitLabel={warehouse ? 'Save changes' : 'Create warehouse'}
      isPending={save.isPending}
      disabled={!branchId || !form.name.trim() || !form.code.trim()}
      onSubmit={() => submit()}
      onCancel={onDone}
    >
      {warehouse ? null : (
        <Field label="Branch" htmlFor="warehouse-branch">
          <Select
            id="warehouse-branch"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
          >
            <option value="">Select…</option>
            {branches.data?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Name" htmlFor="warehouse-name">
        <Input
          id="warehouse-name"
          maxLength={120}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>
      <Field label="Code" htmlFor="warehouse-code">
        <Input
          id="warehouse-code"
          maxLength={30}
          value={form.code}
          onChange={(e) => setForm({ ...form, code: e.target.value })}
        />
      </Field>
    </FormCard>
  );
}
