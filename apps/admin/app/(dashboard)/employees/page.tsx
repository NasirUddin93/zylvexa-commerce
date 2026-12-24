'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type MemberDto, PERMISSIONS } from '@zylvexa/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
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
import { InviteForm } from '@/features/employees/invite-form';
import { MemberForm } from '@/features/employees/member-form';
import { useCan, useMe } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

interface InvitationDto {
  id: string;
  email: string;
  expiresAt: string;
}

export default function EmployeesPage() {
  const can = useCan();
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  /** 'new' invites someone; otherwise the id of the member being changed. */
  const [editing, setEditing] = useState<string | null>(null);
  const members = useQuery({
    queryKey: ['members'],
    queryFn: () => api.get<MemberDto[]>('/members'),
  });
  const member = members.data?.find((m) => m.id === editing);
  const invitations = useQuery({
    queryKey: ['invitations'],
    queryFn: () => api.get<InvitationDto[]>('/invitations'),
  });
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACTIVE' | 'SUSPENDED' }) =>
      api.patch(`/members/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['members'] }),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/invitations/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['invitations'] }),
  });

  return (
    <>
      <PageHeader
        title="Employees"
        actions={
          can(PERMISSIONS.MEMBERS_INVITE) && !editing ? (
            <Button onClick={() => setEditing('new')}>Invite employee</Button>
          ) : null
        }
      />
      {editing === 'new' ? <InviteForm onDone={() => setEditing(null)} /> : null}
      {member ? (
        <MemberForm key={member.id} member={member} onDone={() => setEditing(null)} />
      ) : null}
      {setStatus.error ? (
        <div className="mb-3">
          <ErrorState message={errorMessage(setStatus.error)} />
        </div>
      ) : null}
      <Card>
        {members.isLoading ? (
          <LoadingState />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Email</TH>
                <TH>Roles</TH>
                <TH>Branches</TH>
                <TH>Status</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {members.data?.map((m) => (
                <TR key={m.id}>
                  <TD className="font-medium">{m.name}</TD>
                  <TD>{m.email}</TD>
                  <TD>{m.roles.map((r) => r.name).join(', ')}</TD>
                  <TD className="text-xs">
                    {m.allBranches
                      ? 'All branches'
                      : m.branches.map((b) => b.name).join(', ') || 'None'}
                  </TD>
                  <TD>
                    <Badge variant={m.status === 'ACTIVE' ? 'success' : 'danger'}>{m.status}</Badge>
                  </TD>
                  <TD className="whitespace-nowrap text-right">
                    {can(PERMISSIONS.MEMBERS_MANAGE) && m.userId !== me?.user.id ? (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditing(m.id);
                            window.scrollTo({ top: 0 });
                          }}
                        >
                          Change access
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setStatus.mutate({
                              id: m.id,
                              status: m.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                            })
                          }
                        >
                          {m.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                        </Button>
                      </>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
      {invitations.data?.length ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Pending invitations</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-slate-100 text-sm">
              {invitations.data.map((i) => (
                <li key={i.id} className="flex items-center justify-between py-2">
                  <span>
                    {i.email}{' '}
                    <span className="text-slate-500">
                      · expires {new Date(i.expiresAt).toLocaleDateString()}
                    </span>
                  </span>
                  {can(PERMISSIONS.MEMBERS_INVITE) ? (
                    <Button size="sm" variant="ghost" onClick={() => revoke.mutate(i.id)}>
                      Revoke
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
