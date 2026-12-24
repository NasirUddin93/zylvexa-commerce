'use client';

import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type InventoryBalanceDto,
  type StockTransferDto,
  type TransferDestinationDto,
  type WarehouseDto,
} from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
  ErrorState,
  Field,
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
import { useState } from 'react';
import { type VariantOption, VariantSearch } from '@/features/purchases/variant-search';
import { useIdempotentPost } from '@/hooks/use-idempotent-post';
import { api, errorMessage } from '@/lib/api-client';

type Line = VariantOption & { quantity: string };

const isQuantity = (value: string) =>
  /^\d{1,7}$/.test(value) && Number(value) >= 1 && Number(value) <= 1_000_000;

export function TransferForm({
  onSaved,
  onCancel,
}: {
  onSaved: (transfer: StockTransferDto) => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const sources = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  const destinations = useQuery({
    queryKey: ['warehouses', 'destinations'],
    queryFn: () => api.get<TransferDestinationDto[]>('/inventory/transfers/destinations'),
  });
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const stock = useQueries({
    queries: lines.map((l) => ({
      queryKey: ['inventory', 'available', source, l.variantId],
      queryFn: async () => {
        const { items } = await api.list<InventoryBalanceDto>('/inventory/balances', {
          warehouseId: source,
          variantId: l.variantId,
        });
        return items[0]?.available ?? 0;
      },
      enabled: !!source,
    })),
  });
  const save = useIdempotentPost<StockTransferDto>('/inventory/transfers', {
    onSuccess: async (transfer) => {
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      onSaved(transfer);
    },
  });

  if (sources.isLoading || destinations.isLoading) return <LoadingState />;
  const loadError = sources.error ?? destinations.error;
  if (loadError) return <ErrorState message={errorMessage(loadError)} />;

  const valid =
    source &&
    destination &&
    lines.length > 0 &&
    lines.length <= 200 &&
    lines.every((l) => isQuantity(l.quantity));
  // Goods that are not there can be planned in a draft, but not sent.
  const inStock = lines.every((l, i) => Number(l.quantity) <= (stock[i]?.data ?? 0));
  const submit = (dispatch: boolean) =>
    save.submit({
      sourceWarehouseId: source,
      destinationWarehouseId: destination,
      note: note.trim() || undefined,
      dispatch,
      items: lines.map((l) => ({ variantId: l.variantId, quantity: Number(l.quantity) })),
    });

  return (
    <form className="space-y-6" onSubmit={(e) => e.preventDefault()}>
      {save.error ? <ErrorState message={errorMessage(save.error)} /> : null}
      <Card>
        <CardContent className="grid gap-4 pt-5 md:grid-cols-3">
          <Field label="From warehouse" htmlFor="source">
            <Select
              id="source"
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                if (e.target.value === destination) setDestination('');
              }}
            >
              <option value="">Select…</option>
              {sources.data?.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="To warehouse" htmlFor="destination">
            <Select
              id="destination"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            >
              <option value="">Select…</option>
              {destinations.data
                ?.filter((w) => w.id !== source)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Note" htmlFor="note">
            <Input
              id="note"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <div className="p-4">
          <VariantSearch
            excludeIds={lines.map((l) => l.variantId)}
            onAdd={(v) => setLines([...lines, { ...v, quantity: '1' }])}
          />
        </div>
        {lines.length ? (
          <Table>
            <THead>
              <TR>
                <TH>Product</TH>
                <TH className="text-right">Available</TH>
                <TH className="w-36">Quantity</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {lines.map((l, i) => {
                const available = stock[i]?.data;
                const invalid =
                  !isQuantity(l.quantity) ||
                  (available !== undefined && Number(l.quantity) > available);
                return (
                  <TR key={l.variantId}>
                    <TD>
                      <span className="font-medium text-slate-900">{l.label}</span>
                      <span className="block font-mono text-xs text-slate-500">{l.sku}</span>
                    </TD>
                    <TD className={`text-right tabular-nums ${invalid ? 'text-red-700' : ''}`}>
                      {available ?? '—'}
                    </TD>
                    <TD>
                      <Input
                        aria-label={`Quantity of ${l.label}`}
                        type="number"
                        min={1}
                        step={1}
                        aria-invalid={invalid}
                        value={l.quantity}
                        onChange={(e) =>
                          setLines(
                            lines.map((x) =>
                              x.variantId === l.variantId ? { ...x, quantity: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </TD>
                    <TD className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Remove ${l.label}`}
                        onClick={() => setLines(lines.filter((x) => x.variantId !== l.variantId))}
                      >
                        Remove
                      </Button>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        ) : null}
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={!valid || !inStock || save.isPending}
          onClick={() => submit(true)}
        >
          Send now
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!valid || save.isPending}
          onClick={() => submit(false)}
        >
          Save as draft
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <p className="text-sm text-slate-500">
          Sending takes the goods out of stock. A draft changes nothing.
        </p>
      </div>
    </form>
  );
}
