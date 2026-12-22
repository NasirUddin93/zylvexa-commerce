'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type AuditLogDto } from '@zylvexa/contracts';
import { Card, ErrorState, LoadingState, Table, TBody, TD, TH, THead, TR } from '@zylvexa/ui';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { api, errorMessage } from '@/lib/api-client';

export default function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const logs = useQuery({
    queryKey: ['audit-logs', page],
    queryFn: () => api.list<AuditLogDto>('/audit-logs', { page, pageSize: 50 }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Audit log" description="Append-only record of business changes" />
      <Card>
        {logs.isLoading ? (
          <LoadingState />
        ) : logs.error ? (
          <ErrorState message={errorMessage(logs.error)} />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>When</TH>
                <TH>Who</TH>
                <TH>Action</TH>
                <TH>Entity</TH>
                <TH>IP</TH>
              </TR>
            </THead>
            <TBody>
              {logs.data?.items.map((l) => (
                <TR key={l.id}>
                  <TD className="whitespace-nowrap text-xs">
                    {new Date(l.createdAt).toLocaleString()}
                  </TD>
                  <TD className="text-xs">{l.actorEmail ?? 'system'}</TD>
                  <TD>
                    <code className="text-xs">{l.action}</code>
                  </TD>
                  <TD className="text-xs text-slate-500">{l.entityType}</TD>
                  <TD className="text-xs text-slate-500">{l.ip ?? '—'}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination meta={logs.data?.meta} onPage={setPage} />
      </Card>
    </>
  );
}
