'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  type InventoryBalanceDto,
  type InventoryMovementDto,
  PERMISSIONS,
} from '@zylvexa/contracts';
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { AdjustStockForm } from '@/features/inventory/adjust-stock-form';
import { TransferList } from '@/features/inventory/transfer-list';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

const TABS = [
  { key: 'balances', label: 'Stock levels' },
  { key: 'movements', label: 'Movement history' },
  { key: 'transfers', label: 'Transfers' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

export default function InventoryPage() {
  const can = useCan();
  const [tab, setTab] = useState<TabKey>('balances');
  // Coming back from a transfer opens its tab. Read here, because the server does not know the address.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'transfers') setTab('transfers');
  }, []);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [adjusting, setAdjusting] = useState(false);

  const balances = useQuery({
    queryKey: ['inventory', 'balances', page, search, lowStock],
    queryFn: () =>
      api.list<InventoryBalanceDto>('/inventory/balances', {
        page,
        search,
        lowStock: lowStock || undefined,
      }),
    enabled: tab === 'balances',
    placeholderData: keepPreviousData,
  });
  const movements = useQuery({
    queryKey: ['inventory', 'movements', page],
    queryFn: () => api.list<InventoryMovementDto>('/inventory/movements', { page }),
    enabled: tab === 'movements',
    placeholderData: keepPreviousData,
  });
  const active = tab === 'balances' ? balances : movements;

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Every stock change is recorded in an immutable ledger"
        actions={
          <>
            {can(PERMISSIONS.INVENTORY_TRANSFER) ? (
              <Link
                className={buttonVariants({ variant: 'outline' })}
                href="/inventory/transfers/new"
              >
                New transfer
              </Link>
            ) : null}
            {can(PERMISSIONS.INVENTORY_ADJUST) && !adjusting ? (
              <Button onClick={() => setAdjusting(true)}>Adjust stock</Button>
            ) : null}
          </>
        }
      />
      {adjusting ? <AdjustStockForm onDone={() => setAdjusting(false)} /> : null}
      <div className="mb-3 flex gap-2" role="tablist">
        {TABS.map((t) => (
          <Button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            size="sm"
            variant={tab === t.key ? 'default' : 'outline'}
            onClick={() => (setTab(t.key), setPage(1))}
          >
            {t.label}
          </Button>
        ))}
      </div>
      {tab === 'transfers' ? (
        <TransferList />
      ) : (
        <Card>
          {tab === 'balances' ? (
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
              <Input
                aria-label="Search stock"
                placeholder="Search SKU or product"
                className="max-w-xs"
                value={search}
                onChange={(e) => (setSearch(e.target.value), setPage(1))}
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={lowStock}
                  onChange={(e) => (setLowStock(e.target.checked), setPage(1))}
                />{' '}
                Low stock only
              </label>
            </div>
          ) : null}
          {active.isLoading ? (
            <LoadingState />
          ) : active.error ? (
            <ErrorState message={errorMessage(active.error)} />
          ) : tab === 'balances' ? (
            !balances.data?.items.length ? (
              <div className="p-4">
                <EmptyState
                  title="No stock lines"
                  description="Record an adjustment to add opening stock."
                />
              </div>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Product</TH>
                    <TH>SKU</TH>
                    <TH>Warehouse</TH>
                    <TH className="text-right">On hand</TH>
                    <TH className="text-right">Reserved</TH>
                    <TH className="text-right">Available</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {balances.data.items.map((b) => (
                    <TR key={`${b.warehouseId}-${b.variantId}`}>
                      <TD className="font-medium">
                        {b.productName} <span className="text-slate-500">· {b.variantName}</span>
                      </TD>
                      <TD className="font-mono text-xs">{b.sku}</TD>
                      <TD>{b.warehouseName}</TD>
                      <TD className="text-right tabular-nums">{b.onHand}</TD>
                      <TD className="text-right tabular-nums">{b.reserved}</TD>
                      <TD className="text-right font-semibold tabular-nums">{b.available}</TD>
                      <TD>{b.isLowStock ? <Badge variant="warning">Low</Badge> : null}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )
          ) : !movements.data?.items.length ? (
            <div className="p-4">
              <EmptyState title="No movements yet" />
            </div>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>When</TH>
                  <TH>Type</TH>
                  <TH className="text-right">Qty</TH>
                  <TH className="text-right">Balance after</TH>
                  <TH>Reference</TH>
                </TR>
              </THead>
              <TBody>
                {movements.data.items.map((m) => (
                  <TR key={m.id}>
                    <TD className="whitespace-nowrap text-xs">
                      {new Date(m.createdAt).toLocaleString()}
                    </TD>
                    <TD>
                      <Badge>{m.type}</Badge>
                    </TD>
                    <TD
                      className={`text-right tabular-nums ${m.quantity < 0 ? 'text-red-700' : 'text-emerald-700'}`}
                    >
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </TD>
                    <TD className="text-right tabular-nums">{m.balanceAfter}</TD>
                    <TD className="text-xs text-slate-500">
                      {m.referenceType ?? '—'} {m.note ? `· ${m.note}` : ''}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination meta={active.data?.meta} onPage={setPage} />
        </Card>
      )}
    </>
  );
}
