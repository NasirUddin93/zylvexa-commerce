'use client';

import {
  type GoodsReceiptDto,
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderDto,
  type SupplierReturnDto,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { Select } from '@zylvexa/ui';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { DocumentList } from '@/components/document-list';
import { formatDateTime, humanize } from '@/lib/format';
import { OrderStatusBadge, statusLabel } from './shared';

function OrderLink({ id, children }: { id: string; children: ReactNode }) {
  return (
    <Link className="font-medium text-slate-900 underline" href={`/purchases/${id}`}>
      {children}
    </Link>
  );
}

export function OrderList() {
  const [status, setStatus] = useState('');
  return (
    <DocumentList<PurchaseOrderDto>
      scope="purchases"
      path="/purchase-orders"
      searchLabel="Search order number"
      empty="No purchase orders found"
      filter={{ status }}
      filters={(resetPage) => (
        <Select
          aria-label="Status"
          className="w-52"
          value={status}
          onChange={(e) => (setStatus(e.target.value), resetPage())}
        >
          <option value="">All statuses</option>
          {PURCHASE_ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </Select>
      )}
      columns={[
        { header: 'Order', cell: (o) => <OrderLink id={o.id}>{o.number}</OrderLink> },
        { header: 'Supplier', cell: (o) => o.supplierName },
        { header: 'Warehouse', cell: (o) => o.warehouseName },
        { header: 'Expected', cell: (o) => o.expectedOn ?? '—' },
        { header: 'Status', cell: (o) => <OrderStatusBadge status={o.status} /> },
        { header: 'Total', right: true, cell: (o) => formatMoney(o.total, o.currency) },
      ]}
    />
  );
}

export function ReceiptList() {
  return (
    <DocumentList<GoodsReceiptDto>
      scope="purchases"
      path="/goods-receipts"
      searchLabel="Search receipt or delivery note"
      empty="No goods received yet"
      columns={[
        { header: 'Receipt', cell: (r) => r.number },
        {
          header: 'Order',
          cell: (r) => <OrderLink id={r.purchaseOrderId}>{r.purchaseOrderNumber}</OrderLink>,
        },
        { header: 'Supplier', cell: (r) => r.supplierName },
        { header: 'Warehouse', cell: (r) => r.warehouseName },
        { header: 'Delivery note', cell: (r) => r.supplierReference ?? '—' },
        { header: 'When', cell: (r) => formatDateTime(r.createdAt) },
        { header: 'Total', right: true, cell: (r) => formatMoney(r.total, r.currency) },
      ]}
    />
  );
}

export function ReturnList() {
  return (
    <DocumentList<SupplierReturnDto>
      scope="purchases"
      path="/supplier-returns"
      searchLabel="Search return number"
      empty="No goods returned yet"
      columns={[
        { header: 'Return', cell: (r) => r.number },
        {
          header: 'Receipt',
          cell: (r) => <OrderLink id={r.purchaseOrderId}>{r.goodsReceiptNumber}</OrderLink>,
        },
        { header: 'Supplier', cell: (r) => r.supplierName },
        { header: 'Warehouse', cell: (r) => r.warehouseName },
        { header: 'Reason', cell: (r) => humanize(r.reason) },
        { header: 'When', cell: (r) => formatDateTime(r.createdAt) },
        { header: 'Total', right: true, cell: (r) => formatMoney(r.total, r.currency) },
      ]}
    />
  );
}
