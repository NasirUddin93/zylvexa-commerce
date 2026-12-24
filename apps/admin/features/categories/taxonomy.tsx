'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BrandDto, type CategoryDto, PERMISSIONS } from '@zylvexa/contracts';
import { slugify } from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Select,
} from '@zylvexa/ui';
import { useState } from 'react';
import { type Column, DataTable } from '@/components/data-table';
import { FormCard } from '@/components/form-card';
import { useCan } from '@/hooks/use-me';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { changesFrom } from '@/lib/changes';

/** Categories and brands work the same, except that categories have a parent. */
interface Kind {
  key: 'categories' | 'brands';
  one: string;
  slugLabel: string;
  permission: typeof PERMISSIONS.CATEGORIES_MANAGE | typeof PERMISSIONS.BRANDS_MANAGE;
}
type Row = BrandDto & Partial<Pick<CategoryDto, 'parentId'>>;

const CATEGORIES: Kind = {
  key: 'categories',
  one: 'category',
  slugLabel: 'Web address',
  permission: PERMISSIONS.CATEGORIES_MANAGE,
};
const BRANDS: Kind = {
  key: 'brands',
  one: 'brand',
  slugLabel: 'Short name',
  permission: PERMISSIONS.BRANDS_MANAGE,
};

/** The row and everything below it. None of them can become its parent. */
function branchOf(rows: Row[], id: string): Set<string> {
  const ids = new Set([id]);
  for (let size = 0; size !== ids.size;) {
    size = ids.size;
    for (const r of rows) if (r.parentId && ids.has(r.parentId)) ids.add(r.id);
  }
  return ids;
}

function EditForm({
  kind,
  row,
  rows,
  onDone,
}: {
  kind: Kind;
  row?: Row;
  rows: Row[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [saved] = useState({
    name: row?.name ?? '',
    slug: row?.slug ?? '',
    parentId: row?.parentId ?? '',
  });
  const [form, setForm] = useState(saved);
  const save = useMutation({
    mutationFn: (_: void) => {
      const { parentId, ...rest } = changesFrom(saved, form);
      const body = {
        ...rest,
        // Left empty, the API makes it from the name.
        slug: rest.slug || undefined,
        ...(parentId === undefined ? {} : { parentId: parentId || null }),
      };
      return row ? api.patch(`/${kind.key}/${row.id}`, body) : api.post(`/${kind.key}`, body);
    },
    onSuccess: async () => {
      // Products are listed with the names of their category and brand.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [kind.key] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
      ]);
      onDone();
    },
  });
  const submit = useSingleFlight(save.mutateAsync);
  // The API makes it from Latin letters and digits, so a Bangla name needs one of its own.
  const needsSlug = !form.slug.trim() && !!form.name.trim() && (!!row || !slugify(form.name, 140));
  const slugHint = needsSlug
    ? 'needed, in English letters'
    : row && kind === CATEGORIES
      ? 'changing it breaks old links'
      : row
        ? 'lowercase, no spaces'
        : 'optional';
  const excluded = row ? branchOf(rows, row.id) : new Set<string>();

  return (
    <FormCard
      title={row ? `Edit ${row.name}` : `New ${kind.one}`}
      error={save.error}
      duplicate={`Another ${kind.one} already uses this name or ${kind.slugLabel.toLowerCase()}`}
      submitLabel={row ? 'Save changes' : `Create ${kind.one}`}
      isPending={save.isPending}
      disabled={!form.name.trim() || needsSlug}
      onSubmit={() => submit()}
      onCancel={onDone}
    >
      <Field label="Name" htmlFor="taxonomy-name">
        <Input
          id="taxonomy-name"
          maxLength={120}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>
      <Field label={`${kind.slugLabel} (${slugHint})`} htmlFor="taxonomy-slug">
        <Input
          id="taxonomy-slug"
          maxLength={140}
          placeholder="made-from-the-name"
          className="font-mono text-xs"
          value={form.slug}
          onChange={(e) => setForm({ ...form, slug: e.target.value })}
        />
      </Field>
      {kind === CATEGORIES ? (
        <Field label="Parent category" htmlFor="taxonomy-parent">
          <Select
            id="taxonomy-parent"
            value={form.parentId}
            onChange={(e) => setForm({ ...form, parentId: e.target.value })}
          >
            <option value="">No parent</option>
            {rows
              .filter((r) => !excluded.has(r.id))
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </Select>
        </Field>
      ) : null}
    </FormCard>
  );
}

function Taxonomy({ kind }: { kind: Kind }) {
  const canManage = useCan()(kind.permission);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const query = useQuery({
    queryKey: [kind.key],
    queryFn: () => api.get<Row[]>(`/${kind.key}`),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/${kind.key}/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [kind.key] }),
  });
  const rows = query.data ?? [];
  const names = new Map(rows.map((r) => [r.id, r.name]));
  const error = query.error ?? remove.error;

  const columns: Column<Row>[] = [
    { header: 'Name', cell: (r) => <span className="font-medium">{r.name}</span> },
    { header: kind.slugLabel, cell: (r) => <span className="font-mono text-xs">{r.slug}</span> },
  ];
  if (kind === CATEGORIES) {
    columns.push({
      header: 'Parent',
      cell: (r) => (r.parentId ? names.get(r.parentId) : undefined) ?? '—',
    });
  }
  if (canManage) {
    columns.push({
      header: '',
      right: true,
      cell: (r) => (
        <>
          <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={remove.isPending}
            onClick={() => confirm(`Delete ${r.name}?`) && remove.mutate(r.id)}
          >
            Delete
          </Button>
        </>
      ),
    });
  }

  return (
    <>
      {editing ? (
        <EditForm
          key={editing === 'new' ? 'new' : editing.id}
          kind={kind}
          row={editing === 'new' ? undefined : editing}
          rows={rows}
          onDone={() => setEditing(null)}
        />
      ) : canManage ? (
        <Button className="mb-3" onClick={() => setEditing('new')}>
          New {kind.one}
        </Button>
      ) : null}
      <Card>
        {error ? <ErrorState message={errorMessage(error)} /> : null}
        {query.isLoading ? (
          <LoadingState />
        ) : rows.length ? (
          <DataTable rows={rows} rowKey={(r) => r.id} columns={columns} />
        ) : query.data ? (
          <div className="p-4">
            <EmptyState title={`No ${kind.key} yet`} />
          </div>
        ) : null}
      </Card>
    </>
  );
}

export const Categories = () => <Taxonomy kind={CATEGORIES} />;
export const Brands = () => <Taxonomy kind={BRANDS} />;
