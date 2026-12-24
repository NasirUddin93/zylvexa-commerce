'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Card, CardContent, EmptyState, ErrorState, LoadingState } from '@zylvexa/ui';
import { type ReactNode, useState } from 'react';
import { type Column, DataTable } from '@/components/data-table';
import { Pagination } from '@/components/pagination';
import { api, errorMessage } from '@/lib/api-client';
import { groupDigits } from '@/lib/format';

type Query = Record<string, string | undefined>;

export function Stats({
  items,
}: {
  items: { label: string; value: string | number; hint?: string }[];
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((s) => (
        <Card key={s.label}>
          <CardContent className="pt-5">
            <p className="text-sm text-slate-500">{s.label}</p>
            <p className="text-xl font-semibold">{groupDigits(s.value)}</p>
            {s.hint ? <p className="mt-1 text-xs text-slate-500">{s.hint}</p> : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/** A report in one piece. Keeps the old figures on screen while new ones load. */
export function ReportResult<T>({
  path,
  query,
  isEmpty,
  empty,
  children,
}: {
  path: string;
  query?: Query;
  isEmpty: (data: T) => boolean;
  /** Leave it out when another part of the page says so. */
  empty?: string;
  children: (data: T) => ReactNode;
}) {
  const report = useQuery({
    queryKey: ['reports', path, query],
    queryFn: () => api.get<T>(path, query),
    enabled: !!query,
    placeholderData: keepPreviousData,
  });
  if (!query) return null;
  if (report.error) return <ErrorState message={errorMessage(report.error)} />;
  if (!report.data) return <LoadingState />;
  if (isEmpty(report.data)) return empty ? <EmptyState title={empty} /> : null;
  return children(report.data);
}

/** A long report, one page at a time. Give it a `key` of its filters, so they start at page 1. */
export function ReportPages<T>({
  path,
  query,
  columns,
  rowKey,
  empty,
}: {
  path: string;
  query?: Query;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  empty: string;
}) {
  const [page, setPage] = useState(1);
  const report = useQuery({
    queryKey: ['reports', path, query, page],
    queryFn: () => api.list<T>(path, { ...query, page, pageSize: 25 }),
    enabled: !!query,
    placeholderData: keepPreviousData,
  });
  if (!query) return null;
  if (report.error) return <ErrorState message={errorMessage(report.error)} />;
  if (!report.data) return <LoadingState />;
  if (!report.data.items.length) return <EmptyState title={empty} />;
  return (
    <Card>
      <DataTable columns={columns} rows={report.data.items} rowKey={rowKey} />
      <Pagination meta={report.data.meta} onPage={setPage} />
    </Card>
  );
}
