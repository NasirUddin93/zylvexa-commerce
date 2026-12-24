'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type BranchDto } from '@zylvexa/contracts';
import { Field, Input } from '@zylvexa/ui';
import { useState } from 'react';
import { FormCard } from '@/components/form-card';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api } from '@/lib/api-client';
import { changesFrom } from '@/lib/changes';

const FIELDS = [
  { name: 'name', label: 'Name', maxLength: 120 },
  { name: 'code', label: 'Code, e.g. DHK-01', maxLength: 30 },
  { name: 'phone', label: 'Phone', maxLength: 30 },
  { name: 'address', label: 'Address', maxLength: 500 },
] as const;

/** Creates a branch, or edits the one passed in. */
export function BranchForm({ branch, onDone }: { branch?: BranchDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [saved] = useState({
    name: branch?.name ?? '',
    code: branch?.code ?? '',
    phone: branch?.phone ?? '',
    address: branch?.address ?? '',
  });
  const [form, setForm] = useState(saved);
  const save = useMutation({
    mutationFn: (_: void) =>
      branch
        ? api.patch(`/branches/${branch.id}`, changesFrom(saved, form))
        : api.post('/branches', {
            ...form,
            phone: form.phone || undefined,
            address: form.address || undefined,
          }),
    onSuccess: async () => {
      // Employees are listed with the names of their branches.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['branches'] }),
        queryClient.invalidateQueries({ queryKey: ['members'] }),
      ]);
      onDone();
    },
  });
  const submit = useSingleFlight(save.mutateAsync);

  return (
    <FormCard
      title={branch ? `Edit ${branch.name}` : 'New branch'}
      error={save.error}
      duplicate="Another branch already uses this code"
      submitLabel={branch ? 'Save changes' : 'Create branch'}
      isPending={save.isPending}
      disabled={!form.name.trim() || !form.code.trim()}
      onSubmit={() => submit()}
      onCancel={onDone}
    >
      {FIELDS.map((f) => (
        <Field key={f.name} label={f.label} htmlFor={`branch-${f.name}`}>
          <Input
            id={`branch-${f.name}`}
            maxLength={f.maxLength}
            value={form[f.name]}
            onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
          />
        </Field>
      ))}
    </FormCard>
  );
}
