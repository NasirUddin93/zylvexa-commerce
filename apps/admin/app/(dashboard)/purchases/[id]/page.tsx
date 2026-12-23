'use client';

import { useQuery } from '@tanstack/react-query';
import {
  type GoodsReceiptDto,
  PERMISSIONS,
  type PurchaseOrderDto,
  type SupplierReturnDto,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingState,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { OrderActions } from '@/features/purchases/order-actions';
import { PurchaseOrderForm } from '@/features/purchases/order-form';
import { ReceiveGoodsForm, ReturnGoodsForm } from '@/features/purchases/quantity-form';
import { formatDateTime, humanize, OrderStatusBadge } from '@/features/purchases/shared';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

type Mode = { kind: 'edit' } | { kind: 'receive' } | { kind: 'return'; receipt: GoodsReceiptDto };

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-sm text-slate-900">{children}</dd>
    </div>
  );
}

export default function PurchaseOrderPage() {
  const { id } = useParams<{ id: string }>();
  const canManage = useCan()(PERMISSIONS.PURCHASES_MANAGE);
  const [mode, setMode] = useState<Mode | null>(null);
  const close = () => setMode(null);

  const query = useQuery({
    queryKey: ['purchases', 'order', id],
    queryFn: () => api.get<PurchaseOrderDto>(`/purchase-orders/${id}`),
  });
  const receipts = useQuery({
    queryKey: ['purchases', 'order', id, 'receipts'],
    queryFn: () =>
      api.list<GoodsReceiptDto>('/goods-receipts', { purchaseOrderId: id, pageSize: 100 }),
  });
  const returns = useQuery({
    queryKey: ['purchases', 'order', id, 'returns'],
    queryFn: () =>
      api.list<SupplierReturnDto>('/supplier-returns', { purchaseOrderId: id, pageSize: 100 }),
  });

  if (query.isLoading) return <LoadingState />;
  if (query.error || !query.data) {
    return (
      <div className="space-y-4">
        <ErrorState message={errorMessage(query.error)} />
        <Link className="text-sm underline" href="/purchases">
          Back to purchases
        </Link>
      </div>
    );
  }
  const order = query.data;
  const money = (value: string) => formatMoney(value, order.currency);
  const receivable = order.status === 'APPROVED' || order.status === 'PARTIALLY_RECEIVED';

  if (mode?.kind === 'edit' && order.status === 'DRAFT') {
    return (
      <>
        <PageHeader title={`Edit ${order.number}`} />
        <PurchaseOrderForm order={order} onSaved={close} onCancel={close} />
      </>
    );
  }

  return (
    <>
      <Link className="text-sm text-slate-500 hover:underline" href="/purchases">
        ← Purchases
      </Link>
      <PageHeader
        title={order.number}
        description={`${order.supplierName} → ${order.warehouseName}`}
        actions={
          canManage && !mode ? (
            <>
              {order.status === 'DRAFT' ? (
                <Button variant="outline" onClick={() => setMode({ kind: 'edit' })}>
                  Edit
                </Button>
              ) : null}
              {receivable ? (
                <Button onClick={() => setMode({ kind: 'receive' })}>Receive goods</Button>
              ) : null}
            </>
          ) : null
        }
      />
      {mode?.kind === 'receive' && receivable ? (
        <ReceiveGoodsForm order={order} onDone={close} />
      ) : mode?.kind === 'return' ? (
        <ReturnGoodsForm key={mode.receipt.id} receipt={mode.receipt} onDone={close} />
      ) : (
        <OrderActions order={order} />
      )}

      <Card className="mb-6">
        <CardContent className="pt-5">
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Detail label="Status">
              <OrderStatusBadge status={order.status} />
            </Detail>
            <Detail label="Expected delivery">{order.expectedOn ?? '—'}</Detail>
            <Detail label="Created">{formatDateTime(order.createdAt)}</Detail>
            <Detail label="Approved">
              {order.approvedAt ? formatDateTime(order.approvedAt) : '—'}
            </Detail>
            {order.note ? <Detail label="Note">{order.note}</Detail> : null}
          </dl>
        </CardContent>
        <Table>
          <THead>
            <TR>
              <TH>Product</TH>
              <TH className="text-right">Ordered</TH>
              <TH className="text-right">Received</TH>
              <TH className="text-right">Unit cost</TH>
              <TH className="text-right">Tax</TH>
              <TH className="text-right">Subtotal</TH>
            </TR>
          </THead>
          <TBody>
            {order.items.map((i) => (
              <TR key={i.variantId}>
                <TD>
                  <span className="font-medium text-slate-900">
                    {i.productName} · {i.variantName}
                  </span>
                  <span className="block font-mono text-xs text-slate-500">{i.sku}</span>
                </TD>
                <TD className="text-right tabular-nums">{i.quantity}</TD>
                <TD className="text-right tabular-nums">{i.receivedQuantity}</TD>
                <TD className="text-right tabular-nums">{i.unitCost}</TD>
                <TD className="text-right tabular-nums">{i.taxRate}%</TD>
                <TD className="whitespace-nowrap text-right tabular-nums">{money(i.subtotal)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <dl className="ml-auto grid max-w-xs grid-cols-2 gap-1 p-4 text-right text-sm tabular-nums">
          <dt className="text-slate-500">Subtotal</dt>
          <dd>{money(order.subtotal)}</dd>
          <dt className="text-slate-500">Tax</dt>
          <dd>{money(order.taxTotal)}</dd>
          <dt className="font-semibold">Total</dt>
          <dd className="font-semibold">{money(order.total)}</dd>
        </dl>
      </Card>

      {receipts.error || returns.error ? (
        <ErrorState message={errorMessage(receipts.error ?? returns.error)} />
      ) : null}
      {receipts.data?.items.length ? (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Goods received</CardTitle>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Receipt</TH>
                <TH>When</TH>
                <TH>Delivery note</TH>
                <TH>Products</TH>
                <TH className="text-right">Total</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {receipts.data.items.map((r) => (
                <TR key={r.id}>
                  <TD className="whitespace-nowrap font-mono text-xs">{r.number}</TD>
                  <TD className="whitespace-nowrap text-xs">{formatDateTime(r.createdAt)}</TD>
                  <TD>{r.supplierReference ?? '—'}</TD>
                  <TD className="text-xs">
                    {r.items.map((i) => (
                      <span key={i.variantId} className="block">
                        {i.quantity} × {i.productName} · {i.variantName}
                        {i.returnedQuantity ? ` (${i.returnedQuantity} returned)` : ''}
                      </span>
                    ))}
                  </TD>
                  <TD className="whitespace-nowrap text-right tabular-nums">{money(r.total)}</TD>
                  <TD className="whitespace-nowrap text-right">
                    {canManage && !mode && r.items.some((i) => i.returnedQuantity < i.quantity) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setMode({ kind: 'return', receipt: r });
                          window.scrollTo({ top: 0 });
                        }}
                      >
                        Return goods
                      </Button>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}
      {returns.data?.items.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Returned to supplier</CardTitle>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Return</TH>
                <TH>When</TH>
                <TH>From receipt</TH>
                <TH>Reason</TH>
                <TH>Products</TH>
                <TH className="text-right">Total</TH>
              </TR>
            </THead>
            <TBody>
              {returns.data.items.map((r) => (
                <TR key={r.id}>
                  <TD className="whitespace-nowrap font-mono text-xs">{r.number}</TD>
                  <TD className="whitespace-nowrap text-xs">{formatDateTime(r.createdAt)}</TD>
                  <TD className="whitespace-nowrap font-mono text-xs">{r.goodsReceiptNumber}</TD>
                  <TD>
                    <Badge>{humanize(r.reason)}</Badge>
                  </TD>
                  <TD className="text-xs">
                    {r.items.map((i) => (
                      <span key={i.variantId} className="block">
                        {i.quantity} × {i.productName} · {i.variantName}
                      </span>
                    ))}
                  </TD>
                  <TD className="whitespace-nowrap text-right tabular-nums">{money(r.total)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}
    </>
  );
}
