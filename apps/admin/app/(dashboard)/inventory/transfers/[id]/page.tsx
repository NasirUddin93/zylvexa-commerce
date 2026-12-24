'use client';

import { useQuery } from '@tanstack/react-query';
import { type StockTransferDto } from '@zylvexa/contracts';
import { Card, CardContent, ErrorState, LoadingState } from '@zylvexa/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { DataTable } from '@/components/data-table';
import { Detail } from '@/components/detail';
import { PageHeader } from '@/components/page-header';
import { TransferActions } from '@/features/inventory/transfer-actions';
import { TransferStatusBadge } from '@/features/inventory/transfer-list';
import { api, errorMessage } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

export default function TransferPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({
    queryKey: ['inventory', 'transfer', id],
    queryFn: () => api.get<StockTransferDto>(`/inventory/transfers/${id}`),
  });
  const back = (
    <Link className="text-sm text-slate-500 hover:underline" href="/inventory?tab=transfers">
      ← Transfers
    </Link>
  );

  if (query.isLoading) return <LoadingState />;
  if (!query.data) {
    return (
      <div className="space-y-4">
        <ErrorState message={errorMessage(query.error)} />
        {back}
      </div>
    );
  }
  const transfer = query.data;

  return (
    <>
      {back}
      <PageHeader
        title={transfer.number}
        description={`${transfer.sourceWarehouseName} → ${transfer.destinationWarehouseName}`}
      />
      <TransferActions transfer={transfer} />
      <Card>
        <CardContent className="pt-5">
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Detail label="Status">
              <TransferStatusBadge status={transfer.status} />
            </Detail>
            <Detail label="Created">{formatDateTime(transfer.createdAt)}</Detail>
            <Detail label="Sent">
              {transfer.dispatchedAt ? formatDateTime(transfer.dispatchedAt) : '—'}
            </Detail>
            {transfer.cancelledAt ? (
              <Detail label="Cancelled">{formatDateTime(transfer.cancelledAt)}</Detail>
            ) : (
              <Detail label="Fully received">
                {transfer.completedAt ? formatDateTime(transfer.completedAt) : '—'}
              </Detail>
            )}
            {transfer.note ? <Detail label="Note">{transfer.note}</Detail> : null}
          </dl>
        </CardContent>
        <DataTable
          rows={transfer.items}
          rowKey={(i) => i.variantId}
          columns={[
            {
              header: 'Product',
              cell: (i) => (
                <>
                  <span className="font-medium text-slate-900">
                    {i.productName} · {i.variantName}
                  </span>
                  <span className="block font-mono text-xs text-slate-500">{i.sku}</span>
                </>
              ),
            },
            { header: 'Quantity', right: true, cell: (i) => i.quantity },
            { header: 'Received', right: true, cell: (i) => i.receivedQuantity },
          ]}
        />
      </Card>
    </>
  );
}
