'use client';

import {
  POS_SESSION_STATUSES,
  type PosSaleDto,
  type PosSessionDto,
  type PosSessionStatus,
} from '@zylvexa/contracts';
import { addDecimal, formatMoney } from '@zylvexa/shared-utils';
import { Badge, Select } from '@zylvexa/ui';
import Link from 'next/link';
import { useState } from 'react';
import { type Column } from '@/components/data-table';
import { DocumentList } from '@/components/document-list';
import { formatDateTime, humanize } from '@/lib/format';
import { cashDifferenceText } from './session-forms';

const sumReturns = (s: PosSaleDto) => s.returns.reduce((sum, r) => addDecimal(sum, r.total), '0');

const linkClass = 'whitespace-nowrap font-medium text-slate-900 underline';

export function SessionStatusBadge({ status }: { status: PosSessionStatus }) {
  return <Badge variant={status === 'OPEN' ? 'success' : 'secondary'}>{humanize(status)}</Badge>;
}

/** Completed sales; `sessionId` limits them to one session, whose till and cashier are known. */
export function SaleList({ sessionId = '' }: { sessionId?: string }) {
  const origin: Column<PosSaleDto>[] = [
    { header: 'Terminal', cell: (s) => s.terminalName },
    { header: 'Cashier', cell: (s) => s.cashierName },
  ];
  return (
    <DocumentList<PosSaleDto>
      scope="pos"
      path="/pos/sales"
      searchLabel="Search receipt number"
      empty="No sales found"
      filter={{ sessionId }}
      columns={[
        {
          header: 'Receipt',
          cell: (s) => (
            <Link className={linkClass} href={`/pos/sales/${s.id}`}>
              {s.number}
            </Link>
          ),
        },
        { header: 'When', cell: (s) => formatDateTime(s.createdAt) },
        ...(sessionId ? [] : origin),
        {
          header: 'Items',
          right: true,
          cell: (s) => s.items.reduce((count, i) => count + i.quantity, 0),
        },
        {
          header: 'Paid by',
          cell: (s) => [...new Set(s.payments.map((p) => humanize(p.method)))].join(', ') || '—',
        },
        {
          header: 'Total',
          right: true,
          cell: (s) => (
            <>
              {formatMoney(s.total, s.currency)}
              {s.returns.length ? (
                <span className="block text-xs text-slate-500">
                  −{formatMoney(sumReturns(s), s.currency)} returned
                </span>
              ) : null}
            </>
          ),
        },
      ]}
    />
  );
}

export function SessionList() {
  const [status, setStatus] = useState('');
  return (
    <DocumentList<PosSessionDto>
      scope="pos"
      path="/pos/sessions"
      searchLabel="Search session number"
      empty="No sessions found"
      filter={{ status }}
      filters={(resetPage) => (
        <Select
          aria-label="Status"
          className="w-40"
          value={status}
          onChange={(e) => (setStatus(e.target.value), resetPage())}
        >
          <option value="">Open and closed</option>
          {POS_SESSION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </Select>
      )}
      columns={[
        {
          header: 'Session',
          cell: (s) => (
            <Link className={linkClass} href={`/pos/sessions/${s.id}`}>
              {s.number}
            </Link>
          ),
        },
        { header: 'Terminal', cell: (s) => s.terminalName },
        { header: 'Cashier', cell: (s) => s.cashierName },
        { header: 'Opened', cell: (s) => formatDateTime(s.openedAt) },
        { header: 'Closed', cell: (s) => (s.closedAt ? formatDateTime(s.closedAt) : '—') },
        { header: 'Status', cell: (s) => <SessionStatusBadge status={s.status} /> },
        {
          header: 'Cash count',
          right: true,
          cell: (s) =>
            s.cashDifference === null ? '—' : cashDifferenceText(s.cashDifference, s.currency),
        },
      ]}
    />
  );
}
