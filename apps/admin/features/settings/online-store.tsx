'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { type OnlineStoreSettingsDto, type WarehouseDto } from '@zylvexa/contracts';
import { roundMoney } from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Select,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';
import { AMOUNT_HINT, parseMoney } from '@/lib/money';

/** Whether customers can order online, from which stock and for what delivery fee. */
export function OnlineStoreSettings() {
  const tenantId = useAuthStore((s) => s.tenantId);
  const settings = useQuery({
    queryKey: ['online-store', tenantId],
    queryFn: () => api.get<OnlineStoreSettingsDto>('/online-store'),
    // The form starts from these values, so every visit loads them again.
    gcTime: 0,
  });
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  const error = settings.error ?? warehouses.error;

  return (
    <Card className="mt-6 max-w-xl">
      <CardHeader>
        <CardTitle>Online store</CardTitle>
        <CardDescription>
          While orders are off, your store shows products but customers cannot check out.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <ErrorState message={errorMessage(error)} />
        ) : settings.data && warehouses.data ? (
          <SettingsForm key={tenantId} settings={settings.data} warehouses={warehouses.data} />
        ) : (
          <LoadingState />
        )}
      </CardContent>
    </Card>
  );
}

function SettingsForm({
  settings,
  warehouses,
}: {
  settings: OnlineStoreSettingsDto;
  warehouses: WarehouseDto[];
}) {
  const { currency } = settings;
  const [form, setForm] = useState({
    acceptsOrders: settings.acceptsOrders,
    warehouseId: settings.warehouseId ?? '',
    deliveryFee: roundMoney(settings.deliveryFee, currency),
  });
  const save = useMutation({
    mutationFn: (body: Omit<OnlineStoreSettingsDto, 'currency'>) =>
      api.put<OnlineStoreSettingsDto>('/online-store', body),
  });
  const submit = useSingleFlight(save.mutateAsync);
  const change = (values: Partial<typeof form>) => {
    save.reset();
    setForm({ ...form, ...values });
  };
  const deliveryFee = parseMoney(form.deliveryFee, currency);
  const supplier = warehouses.find((w) => w.id === form.warehouseId);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (deliveryFee) submit({ ...form, deliveryFee });
      }}
    >
      {save.error ? <ErrorState message={errorMessage(save.error)} /> : null}
      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <input
          type="checkbox"
          checked={form.acceptsOrders}
          onChange={(e) => change({ acceptsOrders: e.target.checked })}
        />
        Customers can order online
      </label>
      <Field
        label="Sell stock from"
        htmlFor="storeWarehouse"
        error={
          supplier && !supplier.isActive
            ? 'This warehouse is inactive, so customers cannot order. Choose another one.'
            : undefined
        }
      >
        <Select
          id="storeWarehouse"
          required
          value={form.warehouseId}
          onChange={(e) => change({ warehouseId: e.target.value })}
        >
          <option value="">Choose a warehouse…</option>
          {warehouses
            .filter((w) => w.isActive || w.id === settings.warehouseId)
            .map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
        </Select>
      </Field>
      <Field
        label={`Delivery fee per order (${currency})`}
        htmlFor="deliveryFee"
        error={form.deliveryFee && !deliveryFee ? AMOUNT_HINT : undefined}
      >
        <Input
          id="deliveryFee"
          inputMode="decimal"
          required
          value={form.deliveryFee}
          onChange={(e) => change({ deliveryFee: e.target.value })}
        />
      </Field>
      <p className="text-xs text-slate-500">
        Changes apply to new orders. The store may take a minute to show them.
      </p>
      <Button type="submit" disabled={save.isPending || !deliveryFee}>
        {save.isSuccess ? 'Saved' : 'Save changes'}
      </Button>
    </form>
  );
}
