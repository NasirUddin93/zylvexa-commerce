'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  type GoodsReceiptDto,
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderDto,
  type SupplierReturnDto,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Select,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Pagination } from '@/components/pagination';
import { api, errorMessage } from '@/lib/api-client';
import { formatDateTime, humanize, OrderStatusBadge, statusLabel } from './shared';

interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  right?: boolean;
}

/** Searchable, paginated list of one kind of purchasing document. */
export function DocumentList<T extends { id: string }>({
  path,
  columns,
  searchLabel,
  empty,
  filters,
  filter = {},
}: {
  path: string;
  columns: Column<T>[];
  searchLabel: string;
  empty: string;
  filters?: (resetPage: () => void) => ReactNode;
  filter?: Record<string, string>;
}) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: ['purchases', path, page, search, filter],
    queryFn: () => api.list<T>(path, { page, search, ...filter }),
    placeholderData: keepPreviousData,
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
      {query.isLoading ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState message={errorMessage(query.error)} />
      ) : !query.data?.items.length ? (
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
