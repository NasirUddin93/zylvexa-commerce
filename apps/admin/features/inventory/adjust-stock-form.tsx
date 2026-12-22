'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ADJUSTMENT_REASONS, type ProductDto, type WarehouseDto } from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  Select,
} from '@zylvexa/ui';
import { useRef, useState } from 'react';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api-client';

export function AdjustStockForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  const products = useQuery({
    queryKey: ['products', 'picker'],
    queryFn: () => api.list<ProductDto>('/products', { pageSize: 100, status: 'ACTIVE' }),
  });
  const [form, setForm] = useState({
    warehouseId: '',
    variantId: '',
    quantityDelta: '',
    reason: 'OPENING_BALANCE',
    note: '',
  });
  // One key per logical submission, so a double-click or retry cannot apply the change twice.
  const idempotencyKey = useRef(newIdempotencyKey());

  const mutation = useMutation({
    mutationFn: () =>
      api.post(
        '/inventory/adjustments',
        {
          warehouseId: form.warehouseId,
          reason: form.reason,
          note: form.note || undefined,
          items: [{ variantId: form.variantId, quantityDelta: Number(form.quantityDelta) }],
        },
        { idempotencyKey: idempotencyKey.current },
      ),
    onSuccess: async () => {
      idempotencyKey.current = newIdempotencyKey();
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      onDone();
    },
  });

  const variants =
    products.data?.items.flatMap((p) =>
      p.variants.map((v) => ({ id: v.id, label: `${p.name} — ${v.name} (${v.sku})` })),
    ) ?? [];
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Adjust stock</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={(e) => (e.preventDefault(), mutation.mutate())}
        >
          {mutation.error ? (
            <div className="md:col-span-2">
              <ErrorState message={errorMessage(mutation.error)} />
            </div>
          ) : null}
          <Field label="Warehouse" htmlFor="warehouseId">
            <Select
              id="warehouseId"
              required
              value={form.warehouseId}
              onChange={set('warehouseId')}
            >
              <option value="">Select…</option>
              {warehouses.data?.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Product" htmlFor="variantId">
            <Select id="variantId" required value={form.variantId} onChange={set('variantId')}>
              <option value="">Select…</option>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantity change (+ add, − remove)" htmlFor="quantityDelta">
            <Input
              id="quantityDelta"
              type="number"
              step={1}
              required
              value={form.quantityDelta}
              onChange={set('quantityDelta')}
            />
          </Field>
          <Field label="Reason" htmlFor="reason">
            <Select id="reason" value={form.reason} onChange={set('reason')}>
              {ADJUSTMENT_REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          </Field>
          <div className="md:col-span-2">
            <Field label="Note" htmlFor="note">
              <Input id="note" maxLength={500} value={form.note} onChange={set('note')} />
            </Field>
          </div>
          <div className="flex gap-2 md:col-span-2">
            <Button
              type="submit"
              disabled={
                mutation.isPending || !form.quantityDelta || Number(form.quantityDelta) === 0
              }
            >
              Record adjustment
            </Button>
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
