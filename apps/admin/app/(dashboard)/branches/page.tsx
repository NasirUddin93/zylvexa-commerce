'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BranchDto, PERMISSIONS } from '@zylvexa/contracts';
import { Badge, Button, Card, ErrorState, LoadingState } from '@zylvexa/ui';
import { useState } from 'react';
import { DataTable } from '@/components/data-table';
import { PageHeader } from '@/components/page-header';
import { BranchForm } from '@/features/branches/branch-form';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

export default function BranchesPage() {
  const canManage = useCan()(PERMISSIONS.BRANCHES_MANAGE);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<BranchDto | 'new' | null>(null);
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<BranchDto[]>('/branches'),
  });
  const setActive = useMutation({
    mutationFn: (b: BranchDto) => api.patch(`/branches/${b.id}`, { isActive: !b.isActive }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['branches'] }),
  });
  const toggle = (b: BranchDto) => {
    const warning = `Mark ${b.name} as inactive? Its warehouses keep working until you deactivate them too.`;
    if (!b.isActive || confirm(warning)) setActive.mutate(b);
  };
  const error = branches.error ?? setActive.error;

  return (
    <>
      <PageHeader
        title="Branches"
        description="You only see branches you have access to"
        actions={
          canManage && !editing ? (
            <Button onClick={() => setEditing('new')}>New branch</Button>
          ) : null
        }
      />
      {editing ? (
        <BranchForm
          key={editing === 'new' ? 'new' : editing.id}
          branch={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      ) : null}
      <Card>
        {error ? <ErrorState message={errorMessage(error)} /> : null}
        {branches.isLoading ? <LoadingState /> : null}
        {branches.data ? (
          <DataTable
            rows={branches.data}
            rowKey={(b) => b.id}
            columns={[
              { header: 'Name', cell: (b) => <span className="font-medium">{b.name}</span> },
              { header: 'Code', cell: (b) => <span className="font-mono text-xs">{b.code}</span> },
              { header: 'Phone', cell: (b) => b.phone || '—' },
              { header: 'Address', cell: (b) => b.address || '—' },
              {
                header: 'Status',
                cell: (b) =>
                  b.isActive ? <Badge variant="success">Active</Badge> : <Badge>Inactive</Badge>,
              },
              {
                header: '',
                right: true,
                cell: (b) =>
                  canManage ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(b)}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={setActive.isPending}
                        onClick={() => toggle(b)}
                      >
                        {b.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </>
                  ) : null,
              },
            ]}
          />
        ) : null}
      </Card>
    </>
  );
}
