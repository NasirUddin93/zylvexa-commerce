'use client';

import { type QueryClient } from '@tanstack/react-query';
import { type PurchaseOrderStatus, type SupplierDto } from '@zylvexa/contracts';
import { Badge } from '@zylvexa/ui';
import { api } from '@/lib/api-client';

const STATUS: Record<
  PurchaseOrderStatus,
  { label: string; variant: 'secondary' | 'warning' | 'default' | 'success' | 'danger' }
> = {
  DRAFT: { label: 'Draft', variant: 'secondary' },
  PENDING_APPROVAL: { label: 'Waiting for approval', variant: 'warning' },
  APPROVED: { label: 'Approved', variant: 'default' },
  PARTIALLY_RECEIVED: { label: 'Partly received', variant: 'warning' },
  RECEIVED: { label: 'Received', variant: 'success' },
  CLOSED: { label: 'Closed', variant: 'secondary' },
  CANCELLED: { label: 'Cancelled', variant: 'danger' },
};

export const statusLabel = (status: PurchaseOrderStatus) => STATUS[status].label;

export function OrderStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  return <Badge variant={STATUS[status].variant}>{STATUS[status].label}</Badge>;
}

/** "WRONG_ITEM" → "Wrong item" */
export const humanize = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');

export const formatDateTime = (iso: string) => new Date(iso).toLocaleString();

/** YYYY-MM-DD in the browser's time zone. */
export function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Receipts and returns change stock, so inventory screens must refresh too. */
export function refreshPurchases(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['purchases'] }),
    queryClient.invalidateQueries({ queryKey: ['inventory'] }),
  ]);
}

/** Every active supplier, for pickers (the API returns at most 100 per page). */
export async function fetchActiveSuppliers(): Promise<SupplierDto[]> {
  const all: SupplierDto[] = [];
  for (let page = 1; ; page++) {
    const { items, meta } = await api.list<SupplierDto>('/suppliers', {
      page,
      pageSize: 100,
      isActive: true,
    });
    all.push(...items);
    if (page >= meta.totalPages) return all;
  }
}
