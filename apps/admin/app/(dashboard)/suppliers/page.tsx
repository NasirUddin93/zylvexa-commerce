'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, type SupplierDto } from '@zylvexa/contracts';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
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
import { Pagination } from '@/components/pagination';
import { SupplierForm } from '@/features/suppliers/supplier-form';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

export default function SuppliersPage() {
  const canManage = useCan()(PERMISSIONS.PURCHASES_MANAGE);
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<SupplierDto | 'new' | null>(null);

  const suppliers = useQuery({
    queryKey: ['suppliers', 'list', page, search, showInactive],
    queryFn: () =>
      api.list<SupplierDto>('/suppliers', {
        page,
        search,
        isActive: showInactive ? undefined : true,
      }),
    placeholderData: keepPreviousData,
  });
  const setActive = useMutation({
    mutationFn: (s: SupplierDto) => api.patch(`/suppliers/${s.id}`, { isActive: !s.isActive }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
  });

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Businesses you buy stock from"
        actions={
          canManage && !editing ? (
            <Button onClick={() => setEditing('new')}>New supplier</Button>
          ) : null
        }
      />
      {editing ? (
        <SupplierForm
          key={editing === 'new' ? 'new' : editing.id}
          supplier={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      ) : null}
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <Input
            aria-label="Search suppliers"
            placeholder="Search name, contact or phone"
            className="max-w-xs"
            value={search}
            onChange={(e) => (setSearch(e.target.value), setPage(1))}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => (setShowInactive(e.target.checked), setPage(1))}
            />{' '}
            Show inactive
          </label>
        </div>
        {setActive.error ? <ErrorState message={errorMessage(setActive.error)} /> : null}
        {suppliers.isLoading ? (
          <LoadingState />
        ) : suppliers.error ? (
          <ErrorState message={errorMessage(suppliers.error)} />
        ) : !suppliers.data?.items.length ? (
          <div className="p-4">
            <EmptyState
              title="No suppliers found"
              description="Add a supplier before creating a purchase order."
            />
          </div>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Contact</TH>
                <TH>Phone</TH>
                <TH>Email</TH>
                <TH>Status</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {suppliers.data.items.map((s) => (
                <TR key={s.id}>
                  <TD className="font-medium text-slate-900">{s.name}</TD>
                  <TD>{s.contactName ?? '—'}</TD>
                  <TD>{s.phone ?? '—'}</TD>
                  <TD>{s.email ?? '—'}</TD>
                  <TD>
                    {s.isActive ? <Badge variant="success">Active</Badge> : <Badge>Inactive</Badge>}
                  </TD>
                  <TD className="whitespace-nowrap text-right">
                    {canManage ? (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={setActive.isPending}
                          onClick={() => setActive.mutate(s)}
                        >
                          {s.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination meta={suppliers.data?.meta} onPage={setPage} />
      </Card>
    </>
  );
}
