'use client';

import { CUSTOMER_STATUSES, type CustomerDto, type CustomerStatus } from '@zylvexa/contracts';
import { Badge, Select } from '@zylvexa/ui';
import Link from 'next/link';
import { useState } from 'react';
import { DocumentList } from '@/components/document-list';
import { formatDateTime, humanize } from '@/lib/format';

export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  return <Badge variant={status === 'ACTIVE' ? 'success' : 'danger'}>{humanize(status)}</Badge>;
}

export function CustomerList() {
  const [status, setStatus] = useState('');
  return (
    <DocumentList<CustomerDto>
      scope="customers"
      path="/customers"
      searchLabel="Search name, email or phone"
      empty="No customers found"
      filter={{ status }}
      filters={(resetPage) => (
        <Select
          aria-label="Status"
          className="w-44"
          value={status}
          onChange={(e) => (setStatus(e.target.value), resetPage())}
        >
          <option value="">Active and disabled</option>
          {CUSTOMER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </Select>
      )}
      columns={[
        {
          header: 'Name',
          cell: (c) => (
            <Link className="font-medium text-slate-900 underline" href={`/customers/${c.id}`}>
              {c.name}
            </Link>
          ),
        },
        { header: 'Email', cell: (c) => c.email },
        { header: 'Phone', cell: (c) => c.phone ?? '—' },
        { header: 'Joined', cell: (c) => formatDateTime(c.createdAt) },
        { header: 'Status', cell: (c) => <CustomerStatusBadge status={c.status} /> },
      ]}
    />
  );
}
