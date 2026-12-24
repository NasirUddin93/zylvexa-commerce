'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSION_DESCRIPTIONS, PERMISSIONS, type RoleDto } from '@zylvexa/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingState,
} from '@zylvexa/ui';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { RoleForm } from '@/features/roles/role-form';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

type Mode = { kind: 'new' } | { kind: 'copy' | 'edit'; role: RoleDto };

export default function RolesPage() {
  const can = useCan();
  const canManage = can(PERMISSIONS.ROLES_MANAGE);
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode | null>(null);
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<RoleDto[]>('/roles') });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/roles/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['roles'] }),
  });
  const open = (next: Mode) => {
    remove.reset();
    setMode(next);
    window.scrollTo({ top: 0 });
  };

  if (roles.isLoading) return <LoadingState />;
  const error = roles.error ?? remove.error;
  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="Access is checked on the server for every request, using these explicit permissions."
        actions={
          canManage && !mode ? (
            <Button onClick={() => open({ kind: 'new' })}>New role</Button>
          ) : null
        }
      />
      {mode ? (
        <RoleForm
          role={mode.kind === 'edit' ? mode.role : undefined}
          template={mode.kind === 'copy' ? mode.role : undefined}
          onDone={() => setMode(null)}
        />
      ) : null}
      {error ? (
        <div className="mb-3">
          <ErrorState message={errorMessage(error)} />
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {roles.data?.map((r) => (
          <Card key={r.id}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {r.name}
                {r.isSystem ? <Badge>System</Badge> : null}
                {r.allBranches ? (
                  <Badge variant="success">All branches</Badge>
                ) : (
                  <Badge variant="warning">Assigned branches</Badge>
                )}
              </CardTitle>
              {r.description ? <CardDescription>{r.description}</CardDescription> : null}
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1">
                {r.permissions.map((p) => (
                  <code
                    key={p}
                    title={PERMISSION_DESCRIPTIONS[p]}
                    className="rounded bg-slate-100 px-1.5 py-0.5 text-xs"
                  >
                    {p}
                  </code>
                ))}
              </div>
              {canManage && !mode ? (
                <div className="flex gap-2">
                  {/* The API refuses changes to a role that can do more than oneself. */}
                  {!r.isSystem && r.permissions.every(can) ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => open({ kind: 'edit', role: r })}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={remove.isPending}
                        onClick={() => confirm(`Delete the role ${r.name}?`) && remove.mutate(r.id)}
                      >
                        Delete
                      </Button>
                    </>
                  ) : null}
                  <Button size="sm" variant="ghost" onClick={() => open({ kind: 'copy', role: r })}>
                    Copy
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
