'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BranchDto, PERMISSIONS, type WarehouseDto } from '@zylvexa/contracts';
import { Badge, Button, Card, ErrorState, LoadingState } from '@zylvexa/ui';
import { useState } from 'react';
import { DataTable } from '@/components/data-table';
import { PageHeader } from '@/components/page-header';
import { WarehouseLocations } from '@/features/warehouses/locations';
import { WarehouseForm } from '@/features/warehouses/warehouse-form';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

type Mode = { kind: 'new' } | { kind: 'edit' | 'locations'; warehouse: WarehouseDto };

export default function WarehousesPage() {
  const canManage = useCan()(PERMISSIONS.WAREHOUSES_MANAGE);
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode | null>(null);
  const close = () => setMode(null);
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<BranchDto[]>('/branches'),
  });
  const setActive = useMutation({
    mutationFn: (w: WarehouseDto) => api.patch(`/warehouses/${w.id}`, { isActive: !w.isActive }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['warehouses'] }),
  });
  const toggle = (w: WarehouseDto) => {
    const warning = `Deactivate ${w.name}? No register can be opened there, and if it supplies the online store, the store stops taking orders. Its stock stays.`;
    if (!w.isActive || confirm(warning)) setActive.mutate(w);
  };
  const branchName = new Map(branches.data?.map((b) => [b.id, b.name]));
  const error = warehouses.error ?? setActive.error;

  return (
    <>
      <PageHeader
        title="Warehouses"
        actions={
          canManage && !mode ? (
            <Button onClick={() => setMode({ kind: 'new' })}>New warehouse</Button>
          ) : null
        }
      />
      {mode?.kind === 'locations' ? (
        <WarehouseLocations
          key={mode.warehouse.id}
          warehouse={mode.warehouse}
          canManage={canManage}
          onClose={close}
        />
      ) : mode ? (
        <WarehouseForm
          key={mode.kind === 'edit' ? mode.warehouse.id : 'new'}
          warehouse={mode.kind === 'edit' ? mode.warehouse : undefined}
          onDone={close}
        />
      ) : null}
      <Card>
        {error ? <ErrorState message={errorMessage(error)} /> : null}
        {warehouses.isLoading ? <LoadingState /> : null}
        {warehouses.data ? (
          <DataTable
            rows={warehouses.data}
            rowKey={(w) => w.id}
            columns={[
              { header: 'Name', cell: (w) => <span className="font-medium">{w.name}</span> },
              { header: 'Code', cell: (w) => <span className="font-mono text-xs">{w.code}</span> },
              { header: 'Branch', cell: (w) => branchName.get(w.branchId) ?? '—' },
              {
                header: 'Status',
                cell: (w) =>
                  w.isActive ? <Badge variant="success">Active</Badge> : <Badge>Inactive</Badge>,
              },
              {
                header: '',
                right: true,
                cell: (w) => (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setMode({ kind: 'locations', warehouse: w })}
                    >
                      Locations
                    </Button>
                    {canManage ? (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setMode({ kind: 'edit', warehouse: w })}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={setActive.isPending}
                          onClick={() => toggle(w)}
                        >
                          {w.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </>
                    ) : null}
                  </>
                ),
              },
            ]}
          />
        ) : null}
      </Card>
    </>
  );
}
