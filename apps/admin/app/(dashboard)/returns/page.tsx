'use client';

import { ORDER_RETURN_STATUSES, type OrderReturnListItemDto } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { Select } from '@zylvexa/ui';
import Link from 'next/link';
import { useState } from 'react';
import { DocumentList } from '@/components/document-list';
import { PageHeader } from '@/components/page-header';
import { RETURN, ReturnBadge } from '@/features/orders/shared';
import { formatDateTime, humanize } from '@/lib/format';

export default function ReturnsPage() {
  const [status, setStatus] = useState('');
  return (
    <>
      <PageHeader title="Returns" description="Goods of online orders that come back" />
      <DocumentList<OrderReturnListItemDto>
        scope="orders"
        path="/returns"
        searchLabel="Search return, order or customer"
        empty="No returns found"
        // Customers ask for returns at any time.
        refetchInterval={60_000}
        filter={{ status }}
        filters={(resetPage) => (
          <Select
            aria-label="Status"
            className="w-52"
            value={status}
            onChange={(e) => (setStatus(e.target.value), resetPage())}
          >
            <option value="">Any status</option>
            {ORDER_RETURN_STATUSES.map((s) => (
              <option key={s} value={s}>
                {RETURN[s].label}
              </option>
            ))}
          </Select>
        )}
        columns={[
          {
            header: 'Return',
            cell: (r) => (
              <>
                <Link
                  className="whitespace-nowrap font-medium underline"
                  href={`/orders/${r.order.id}`}
                >
                  {r.number}
                </Link>
                <span className="block whitespace-nowrap text-xs text-slate-500">
                  {r.order.number}
                </span>
              </>
            ),
          },
          { header: 'Created', cell: (r) => formatDateTime(r.createdAt) },
          { header: 'Customer', cell: (r) => r.customerName },
          { header: 'Reason', cell: (r) => humanize(r.reason) },
          {
            header: 'Items',
            right: true,
            cell: (r) => r.items.reduce((sum, i) => sum + i.quantity, 0),
          },
          { header: 'Status', cell: (r) => <ReturnBadge status={r.status} /> },
          { header: 'Value', right: true, cell: (r) => formatMoney(r.value, r.order.currency) },
        ]}
      />
    </>
  );
}
