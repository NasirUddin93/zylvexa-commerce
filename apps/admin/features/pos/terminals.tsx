'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type PosTerminalDto, type WarehouseDto } from '@zylvexa/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Select,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';

const EMPTY = { warehouseId: '', name: '', code: '' };

/** Tills are switched off instead of deleted, so old receipts keep their origin. */
export function Terminals() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const terminals = useQuery({
    queryKey: ['pos', 'terminals'],
    queryFn: () => api.get<PosTerminalDto[]>('/pos/terminals'),
  });
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  const onSettled = () => queryClient.invalidateQueries({ queryKey: ['pos', 'terminals'] });
  const create = useMutation({
    mutationFn: (body: typeof EMPTY) => api.post('/pos/terminals', body),
    onSuccess: () => setForm(EMPTY),
    onSettled,
  });
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; isActive?: boolean }) =>
      api.patch(`/pos/terminals/${id}`, body),
    onSuccess: () => setRenaming(null),
    onSettled,
  });
  const submit = useSingleFlight(create.mutateAsync);
  const error = create.error ?? update.error ?? warehouses.error;

  return (
    <>
      <Card className="mb-6">
        <CardContent className="pt-5">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit({ ...form, name: form.name.trim() });
            }}
          >
            <Select
              aria-label="Warehouse"
              required
              className="max-w-xs"
              value={form.warehouseId}
              onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
            >
              <option value="">Sells stock from…</option>
              {warehouses.data
                ?.filter((w) => w.isActive)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </Select>
            <Input
              aria-label="Terminal name"
              placeholder="Name, e.g. Front counter"
              required
              pattern=".*\S.*"
              maxLength={120}
              className="max-w-xs"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              aria-label="Terminal code"
              placeholder="Code, e.g. T1"
              title="Letters, digits and dashes. Receipt numbers start with it."
              required
              pattern="[A-Z0-9][A-Z0-9\-]*"
              maxLength={20}
              className="max-w-40"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
            <Button type="submit" disabled={create.isPending}>
              Add terminal
            </Button>
          </form>
          <p className="mt-2 text-xs text-slate-500">
            Receipt numbers start with the code. The warehouse and code cannot be changed later.
          </p>
          {error ? (
            <div className="mt-3">
              <ErrorState message={errorMessage(error)} />
            </div>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        {terminals.isLoading ? (
          <LoadingState />
        ) : terminals.error ? (
          <ErrorState message={errorMessage(terminals.error)} />
        ) : !terminals.data?.length ? (
          <div className="p-4">
            <EmptyState title="No terminals yet" />
          </div>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Code</TH>
                <TH>Warehouse</TH>
                <TH>Status</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {terminals.data.map((t) => (
                <TR key={t.id}>
                  <TD className="font-medium">
                    {renaming?.id === t.id ? (
                      <Input
                        aria-label={`New name for ${t.name}`}
                        autoFocus
                        maxLength={120}
                        value={renaming.name}
                        onChange={(e) => setRenaming({ id: t.id, name: e.target.value })}
                      />
                    ) : (
                      t.name
                    )}
                  </TD>
                  <TD className="font-mono text-xs">{t.code}</TD>
                  <TD>{t.warehouseName}</TD>
                  <TD>
                    {t.openSession ? (
                      <Badge variant="warning">In use by {t.openSession.cashierName}</Badge>
                    ) : t.isActive ? (
                      <Badge variant="success">Active</Badge>
                    ) : (
                      <Badge>Inactive</Badge>
                    )}
                  </TD>
                  <TD className="space-x-2 whitespace-nowrap text-right">
                    {renaming?.id === t.id ? (
                      <>
                        <Button
                          size="sm"
                          disabled={update.isPending || !renaming.name.trim()}
                          onClick={() => update.mutate({ id: t.id, name: renaming.name.trim() })}
                        >
                          Save
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setRenaming(null)}>
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Rename ${t.name}`}
                          onClick={() => setRenaming({ id: t.id, name: t.name })}
                        >
                          Rename
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`${t.isActive ? 'Deactivate' : 'Activate'} ${t.name}`}
                          disabled={update.isPending || !!t.openSession}
                          onClick={() => update.mutate({ id: t.id, isActive: !t.isActive })}
                        >
                          {t.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
