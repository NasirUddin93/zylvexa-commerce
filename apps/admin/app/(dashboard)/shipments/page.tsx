'use client';

import { SHIPMENT_STATUSES, type ShipmentListItemDto } from '@zylvexa/contracts';
import { compareDecimal, formatMoney } from '@zylvexa/shared-utils';
import { Select } from '@zylvexa/ui';
import Link from 'next/link';
import { useState } from 'react';
import { DocumentList } from '@/components/document-list';
import { PageHeader } from '@/components/page-header';
import { SHIPMENT, ShipmentBadge } from '@/features/orders/shared';
import { formatDateTime } from '@/lib/format';

export default function ShipmentsPage() {
  const [status, setStatus] = useState('');
  return (
    <>
      <PageHeader title="Shipments" description="Parcels of online orders" />
      <DocumentList<ShipmentListItemDto>
        scope="orders"
        path="/shipments"
        searchLabel="Search order or tracking number"
        empty="No shipments found"
        // Couriers report at any time.
        refetchInterval={60_000}
        filter={{ status }}
        filters={(resetPage) => (
          <Select
            aria-label="Status"
            className="w-44"
            value={status}
            onChange={(e) => (setStatus(e.target.value), resetPage())}
          >
            <option value="">Any status</option>
            {SHIPMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {SHIPMENT[s].label}
              </option>
            ))}
          </Select>
        )}
        columns={[
          {
            header: 'Order',
            cell: (s) => (
              <Link className="font-medium underline" href={`/orders/${s.order.id}`}>
                {s.order.number}
              </Link>
            ),
          },
          { header: 'Created', cell: (s) => formatDateTime(s.createdAt) },
          {
            header: 'To',
            cell: (s) => (
              <>
                {s.recipient.name}
                <span className="block text-xs text-slate-500">
                  {s.recipient.city} · {s.recipient.phone}
                </span>
              </>
            ),
          },
          {
            header: 'Courier',
            cell: (s) => (
              <>
                {s.courierName}
                <span className="block text-xs text-slate-500">{s.trackingNumber}</span>
              </>
            ),
          },
          { header: 'Status', cell: (s) => <ShipmentBadge s={s} /> },
          {
            header: 'To collect',
            right: true,
            cell: (s) =>
              compareDecimal(s.codAmount, '0') > 0
                ? formatMoney(s.codAmount, s.order.currency)
                : '—',
          },
        ]}
      />
    </>
  );
}
