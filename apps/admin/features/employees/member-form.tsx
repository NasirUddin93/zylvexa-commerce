'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type MemberDto } from '@zylvexa/contracts';
import { useState } from 'react';
import { FormCard } from '@/components/form-card';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api } from '@/lib/api-client';
import { type Access, AccessFields } from './access-fields';

const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** Changes the roles and branches of an employee. */
export function MemberForm({ member, onDone }: { member: MemberDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [saved] = useState<Access>({
    roleIds: member.roles.map((r) => r.id),
    branchIds: member.branches.map((b) => b.id),
  });
  const [access, setAccess] = useState(saved);
  const rolesChanged = !sameIds(access.roleIds, saved.roleIds);
  const branchesChanged = !sameIds(access.branchIds, saved.branchIds);
  const save = useMutation({
    mutationFn: async (_: void) => {
      // Branches first: a new role then never works in the old ones.
      if (branchesChanged) {
        await api.put(`/members/${member.id}/branches`, { branchIds: access.branchIds });
      }
      if (rolesChanged) await api.put(`/members/${member.id}/roles`, { roleIds: access.roleIds });
    },
    onSuccess: onDone,
    // Also after a failure: the first of the two may have been saved.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['members'] }),
  });
  const submit = useSingleFlight(save.mutateAsync);

  return (
    <FormCard
      title={`Access of ${member.name}`}
      description={member.email}
      error={save.error}
      submitLabel="Save changes"
      isPending={save.isPending}
      disabled={!access.roleIds.length || (!rolesChanged && !branchesChanged)}
      onSubmit={() => submit()}
      onCancel={onDone}
    >
      <div className="space-y-4 md:col-span-3">
        <AccessFields value={access} current={member.branches} onChange={setAccess} />
      </div>
    </FormCard>
  );
}
