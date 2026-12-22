'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BranchDto, type RoleDto } from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
} from '@zylvexa/ui';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api-client';

export function InviteForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<RoleDto[]>('/roles') });
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<BranchDto[]>('/branches'),
  });
  const [email, setEmail] = useState('');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  const needsBranches = roles.data?.some((r) => roleIds.includes(r.id) && !r.allBranches);

  const invite = useMutation({
    mutationFn: () => api.post('/invitations', { email, roleIds, branchIds }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['invitations'] });
      onDone();
    },
  });

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Invite an employee</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), invite.mutate())}>
          {invite.error ? <ErrorState message={errorMessage(invite.error)} /> : null}
          <Field label="Email" htmlFor="invite-email">
            <Input
              id="invite-email"
              type="email"
              required
              className="max-w-sm"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Roles</legend>
            <div className="flex flex-wrap gap-3">
              {roles.data?.map((r) => (
                <label key={r.id} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={roleIds.includes(r.id)}
                    onChange={() => setRoleIds(toggle(roleIds, r.id))}
                  />{' '}
                  {r.name}
                </label>
              ))}
            </div>
          </fieldset>
          {needsBranches ? (
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Branch access</legend>
              <div className="flex flex-wrap gap-3">
                {branches.data?.map((b) => (
                  <label key={b.id} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={branchIds.includes(b.id)}
                      onChange={() => setBranchIds(toggle(branchIds, b.id))}
                    />{' '}
                    {b.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={invite.isPending || roleIds.length === 0}>
              Send invitation
            </Button>
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
