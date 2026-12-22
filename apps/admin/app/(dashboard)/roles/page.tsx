'use client';

import { useQuery } from '@tanstack/react-query';
import { type RoleDto } from '@zylvexa/contracts';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  LoadingState,
} from '@zylvexa/ui';
import { PageHeader } from '@/components/page-header';
import { api } from '@/lib/api-client';

export default function RolesPage() {
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<RoleDto[]>('/roles') });
  if (roles.isLoading) return <LoadingState />;
  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="Access is checked on the server for every request, using these explicit permissions."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        {roles.data?.map((r) => (
          <Card key={r.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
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
            <CardContent className="flex flex-wrap gap-1">
              {r.permissions.map((p) => (
                <code key={p} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                  {p}
                </code>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
