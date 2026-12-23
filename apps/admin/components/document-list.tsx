'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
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
import { type ReactNode, useState } from 'react';
import { api, errorMessage } from '@/lib/api-client';
import { Pagination } from './pagination';

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  right?: boolean;
}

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
        <Table>
          <THead>
            <TR>
              {columns.map((c) => (
                <TH key={c.header} className={c.right ? 'text-right' : undefined}>
                  {c.header}
                </TH>
              ))}
            </TR>
          </THead>
          <TBody>
            {query.data.items.map((row) => (
              <TR key={row.id}>
                {columns.map((c) => (
                  <TD
                    key={c.header}
                    className={c.right ? 'whitespace-nowrap text-right tabular-nums' : undefined}
                  >
                    {c.cell(row)}
                  </TD>
                ))}
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Pagination meta={query.data?.meta} onPage={setPage} />
    </Card>
  );
}
