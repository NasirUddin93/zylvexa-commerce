'use client';

import { useQuery } from '@tanstack/react-query';
import { type InventoryBalanceDto, type ProductDto, type WarehouseDto } from '@zylvexa/contracts';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingState,
} from '@zylvexa/ui';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '@/components/page-header';
import { useMe } from '@/hooks/use-me';
import { api } from '@/lib/api-client';

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-3xl">{value}</CardTitle>
      </CardHeader>
      {hint ? <CardContent className="text-xs text-slate-500">{hint}</CardContent> : null}
    </Card>
  );
}

export default function OverviewPage() {
  const { data: me } = useMe();
  const products = useQuery({
    queryKey: ['products', 'count'],
    queryFn: () => api.list<ProductDto>('/products', { pageSize: 1 }),
  });
  const lowStock = useQuery({
    queryKey: ['inventory', 'low'],
    queryFn: () =>
      api.list<InventoryBalanceDto>('/inventory/balances', { lowStock: true, pageSize: 1 }),
  });
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  const balances = useQuery({
    queryKey: ['inventory', 'chart'],
    queryFn: () => api.list<InventoryBalanceDto>('/inventory/balances', { pageSize: 100 }),
  });

  const byWarehouse = Object.values(
    (balances.data?.items ?? []).reduce<
      Record<string, { warehouse: string; available: number; reserved: number }>
    >((acc, b) => {
      acc[b.warehouseId] ??= { warehouse: b.warehouseName, available: 0, reserved: 0 };
      acc[b.warehouseId].available += b.available;
      acc[b.warehouseId].reserved += b.reserved;
      return acc;
    }, {}),
  );

  return (
    <>
      <PageHeader title={`Welcome, ${me?.user.name ?? ''}`} description={me?.activeTenant?.name} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Products" value={products.data?.meta.total ?? '—'} />
        <Stat
          label="Low-stock items"
          value={lowStock.data?.meta.total ?? '—'}
          hint="At or below their reorder threshold"
        />
        <Stat label="Warehouses" value={warehouses.data?.length ?? '—'} />
      </div>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Stock by warehouse</CardTitle>
          <CardDescription>Available and reserved units (first 100 stock lines)</CardDescription>
        </CardHeader>
        <CardContent className="h-72">
          {balances.isLoading ? (
            <LoadingState />
          ) : byWarehouse.length === 0 ? (
            <EmptyState
              title="No stock yet"
              description="Add products and record opening stock in Inventory."
            />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byWarehouse}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="warehouse" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="available" stackId="a" fill="#0f172a" name="Available" />
                <Bar dataKey="reserved" stackId="a" fill="#94a3b8" name="Reserved" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </>
  );
}
