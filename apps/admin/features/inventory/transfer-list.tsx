'use client';

import { type StockTransferDto, TRANSFER_STATUSES, type TransferStatus } from '@zylvexa/contracts';
import { Badge, Select } from '@zylvexa/ui';
import Link from 'next/link';
import { useState } from 'react';
import { DocumentList } from '@/components/document-list';
import { formatDateTime } from '@/lib/format';

const STATUS: Record<
  TransferStatus,
  { label: string; variant: 'secondary' | 'default' | 'warning' | 'success' | 'danger' }
> = {
  DRAFT: { label: 'Draft', variant: 'secondary' },
  IN_TRANSIT: { label: 'On the way', variant: 'default' },
  PARTIALLY_RECEIVED: { label: 'Partly received', variant: 'warning' },
  COMPLETED: { label: 'Received', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'danger' },
};

export function TransferStatusBadge({ status }: { status: TransferStatus }) {
  return <Badge variant={STATUS[status].variant}>{STATUS[status].label}</Badge>;
}

export function TransferList() {
  const [status, setStatus] = useState('');
  return (
    <DocumentList<StockTransferDto>
      scope="inventory"
      path="/inventory/transfers"
      searchLabel="Search transfer number"
      empty="No transfers found"
      filter={{ status }}
      filters={(resetPage) => (
        <Select
          aria-label="Status"
          className="w-44"
          value={status}
          onChange={(e) => (setStatus(e.target.value), resetPage())}
        >
          <option value="">Any status</option>
          {TRANSFER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS[s].label}
            </option>
          ))}
        </Select>
      )}
      columns={[
        {
          header: 'Transfer',
          cell: (t) => (
            <Link
              className="whitespace-nowrap font-medium text-slate-900 underline"
              href={`/inventory/transfers/${t.id}`}
            >
              {t.number}
            </Link>
          ),
        },
        { header: 'Created', cell: (t) => formatDateTime(t.createdAt) },
        { header: 'From', cell: (t) => t.sourceWarehouseName },
        { header: 'To', cell: (t) => t.destinationWarehouseName },
        {
          header: 'Units',
          right: true,
          cell: (t) => t.items.reduce((sum, i) => sum + i.quantity, 0),
        },
        { header: 'Status', cell: (t) => <TransferStatusBadge status={t.status} /> },
      ]}
    />
  );
}
