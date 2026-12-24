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
  Textarea,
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
    returnDays: String(settings.returnDays),
    zones: settings.deliveryZones.map((z) => ({
      name: z.name,
      fee: roundMoney(z.fee, currency),
      areas: z.areas.join(', '),
    })),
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
  const zones = form.zones.map((z) => ({
    name: z.name.trim(),
    fee: parseMoney(z.fee, currency),
    areas: z.areas
      .split(/[,\n]/)
      .map((area) => area.trim())
      .filter(Boolean),
  }));
  const zonesOk = zones.every((z) => z.name && z.fee && z.areas.length);
  const changeZone = (index: number, values: Partial<(typeof form.zones)[number]>) =>
    change({ zones: form.zones.map((z, i) => (i === index ? { ...z, ...values } : z)) });
  const supplier = warehouses.find((w) => w.id === form.warehouseId);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!deliveryFee || !zonesOk) return;
        submit({
          acceptsOrders: form.acceptsOrders,
          warehouseId: form.warehouseId,
          deliveryFee,
          returnDays: Number(form.returnDays),
          deliveryZones: zones.map((z) => ({ ...z, fee: z.fee! })),
        });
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
        label={
          form.zones.length
            ? `Delivery fee everywhere else (${currency})`
            : `Delivery fee per order (${currency})`
        }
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
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-slate-700">Delivery zones</legend>
        <p className="text-xs text-slate-500">
          Places with their own fee. The city in the customer’s address decides, then the district.
        </p>
        {form.zones.map((zone, i) => (
          <div key={i} className="space-y-3 rounded-md border border-slate-200 p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Zone" htmlFor={`zoneName${i}`}>
                <Input
                  id={`zoneName${i}`}
                  required
                  maxLength={60}
                  placeholder="Inside Dhaka"
                  value={zone.name}
                  onChange={(e) => changeZone(i, { name: e.target.value })}
                />
              </Field>
              <Field
                label={`Fee (${currency})`}
                htmlFor={`zoneFee${i}`}
                error={zone.fee && !zones[i].fee ? AMOUNT_HINT : undefined}
              >
                <Input
                  id={`zoneFee${i}`}
                  inputMode="decimal"
                  required
                  value={zone.fee}
                  onChange={(e) => changeZone(i, { fee: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Cities or districts, separated by commas" htmlFor={`zoneAreas${i}`}>
              <Textarea
                id={`zoneAreas${i}`}
                required
                placeholder="Dhaka, Dhaka City"
                value={zone.areas}
                onChange={(e) => changeZone(i, { areas: e.target.value })}
              />
            </Field>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => change({ zones: form.zones.filter((_, n) => n !== i) })}
            >
              Remove zone
            </Button>
          </div>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => change({ zones: [...form.zones, { name: '', fee: '', areas: '' }] })}
        >
          Add zone
        </Button>
      </fieldset>
      <Field label="Days in which customers can ask for a return" htmlFor="returnDays">
        <Input
          id="returnDays"
          type="number"
          min={0}
          max={365}
          required
          value={form.returnDays}
          onChange={(e) => change({ returnDays: e.target.value })}
        />
      </Field>
      <p className="text-xs text-slate-500">
        Counted from the delivery. With 0, only you can create returns.
      </p>
      <p className="text-xs text-slate-500">
        Changes apply to new orders. The store may take a minute to show them.
      </p>
      <Button type="submit" disabled={save.isPending || !deliveryFee || !zonesOk}>
        {save.isSuccess ? 'Saved' : 'Save changes'}
      </Button>
    </form>
  );
}
