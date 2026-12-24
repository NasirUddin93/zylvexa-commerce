'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Field, Input } from '@zylvexa/ui';
import { useState } from 'react';
import { FormCard } from '@/components/form-card';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api } from '@/lib/api-client';
import { type Access, AccessFields } from './access-fields';

export function InviteForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [access, setAccess] = useState<Access>({ roleIds: [], branchIds: [] });
  const invite = useMutation({
    mutationFn: (_: void) => api.post('/invitations', { email: email.trim(), ...access }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['invitations'] });
      onDone();
    },
  });
  const submit = useSingleFlight(invite.mutateAsync);

  return (
    <FormCard
      title="Invite an employee"
      error={invite.error}
      submitLabel="Send invitation"
      isPending={invite.isPending}
      disabled={!email.trim() || !access.roleIds.length}
      onSubmit={() => submit()}
      onCancel={onDone}
    >
      <Field label="Email" htmlFor="invite-email">
        <Input
          id="invite-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <div className="space-y-4 md:col-span-3">
        <AccessFields value={access} onChange={setAccess} />
      </div>
    </FormCard>
  );
}
