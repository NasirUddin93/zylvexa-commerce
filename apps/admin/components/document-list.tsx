'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Card, EmptyState, ErrorState, Input, LoadingState } from '@zylvexa/ui';
import { type ReactNode, useState } from 'react';
import { api, errorMessage } from '@/lib/api-client';
import { type Column, DataTable } from './data-table';
import { Pagination } from './pagination';

/** Searchable, paginated list of one kind of document. */
export function DocumentList<T extends { id: string }>({
  scope,
  path,
  columns,
  searchLabel,
  empty,
  filters,
  filter = {},
  refetchInterval,
}: {
  /** First part of the query key, so a module can refresh all of its lists at once. */
  scope: string;
  path: string;
  columns: Column<T>[];
  searchLabel: string;
  empty: string;
  filters?: (resetPage: () => void) => ReactNode;
  filter?: Record<string, string>;
  /** Reloads every so many milliseconds, for documents that arrive from outside. */
  refetchInterval?: number;
}) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: [scope, path, page, search, filter],
    queryFn: () => api.list<T>(path, { page, search, ...filter }),
    placeholderData: keepPreviousData,
    refetchInterval,
  });

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
        <Input
          aria-label={searchLabel}
          placeholder={searchLabel}
          className="max-w-xs"
          value={search}
          onChange={(e) => (setSearch(e.target.value), setPage(1))}
        />
        {filters?.(() => setPage(1))}
      </div>
      {query.error ? <ErrorState message={errorMessage(query.error)} /> : null}
      {query.isLoading ? (
        <LoadingState />
      ) : !query.data ? null : !query.data.items.length ? (
        <div className="p-4">
          <EmptyState title={empty} />
        </div>
      ) : (
        <DataTable columns={columns} rows={query.data.items} rowKey={(row) => row.id} />
      )}
      <Pagination meta={query.data?.meta} onPage={setPage} />
    </Card>
  );
}
