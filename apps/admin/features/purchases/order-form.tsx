'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type PurchaseOrderDto, type WarehouseDto } from '@zylvexa/contracts';
import {
  addDecimal,
  compareDecimal,
  currencyScale,
  formatMoney,
  multiplyDecimal,
  percentOfDecimal,
  roundMoney,
} from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  CardContent,
  ErrorState,
  Field,
  FieldError,
  Input,
  Select,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import { useRef } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useMe } from '@/hooks/use-me';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api-client';
import { fetchActiveSuppliers, refreshPurchases } from './shared';
import { VariantSearch } from './variant-search';

const quantity = z
  .string()
  .regex(/^\d{1,7}$/, 'Whole number')
  .refine((v) => Number(v) >= 1 && Number(v) <= 1_000_000, '1 to 1,000,000');
const cost = z.string().regex(/^\d{1,15}(\.\d{1,4})?$/, 'Use a number like 1250.00');
const tax = z.string().regex(/^(100(\.0{1,4})?|\d{1,2}(\.\d{1,4})?)$/, '0 to 100');

const schema = z.object({
  supplierId: z.string().min(1, 'Choose a supplier'),
  warehouseId: z.string().min(1, 'Choose a warehouse'),
  expectedOn: z.string(),
  note: z.string().trim().max(500),
  items: z
    .array(
      z.object({
        variantId: z.string(),
        sku: z.string(),
        label: z.string(),
        quantity,
        unitCost: cost,
        taxRate: tax,
      }),
    )
    .min(1, 'Add at least one product')
    .max(200, 'An order can have at most 200 products'),
});
type Values = z.infer<typeof schema>;
type Line = Values['items'][number];

/** Same rounding as the API (per line). Null while a field is not a valid number yet. */
function lineTotal(line: Line, currency: string): string | null {
  if (
    !quantity.safeParse(line.quantity).success ||
    !cost.safeParse(line.unitCost).success ||
    !tax.safeParse(line.taxRate).success
  ) {
    return null;
  }
  const scale = currencyScale(currency);
  const subtotal = roundMoney(multiplyDecimal(line.unitCost, Number(line.quantity)), currency);
  return addDecimal(subtotal, percentOfDecimal(subtotal, line.taxRate, scale), scale);
}

/** Creates a purchase order, or edits the draft passed in. */
export function PurchaseOrderForm({
  order,
  onSaved,
  onCancel,
}: {
  order?: PurchaseOrderDto;
  onSaved: (order: PurchaseOrderDto) => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const currency = order?.currency ?? me?.activeTenant?.currency ?? 'BDT';
  const suppliers = useQuery({ queryKey: ['suppliers', 'active'], queryFn: fetchActiveSuppliers });
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });

  const { register, control, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      supplierId: order?.supplierId ?? '',
      warehouseId: order?.warehouseId ?? '',
      expectedOn: order?.expectedOn ?? '',
      note: order?.note ?? '',
      items:
        order?.items.map((i) => ({
          variantId: i.variantId,
          sku: i.sku,
          label: `${i.productName} · ${i.variantName}`,
          quantity: String(i.quantity),
          unitCost: i.unitCost,
          taxRate: i.taxRate,
        })) ?? [],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const lines = useWatch({ control, name: 'items' });
  const lineTotals = lines.map((l) => lineTotal(l, currency));
  const total = lineTotals.every((t) => t !== null)
    ? lineTotals.reduce<string>((sum, t) => addDecimal(sum, t!, currencyScale(currency)), '0')
    : null;

  // One key per form, so a double-click or retry cannot create the order twice.
  const idempotencyKey = useRef(newIdempotencyKey());
  const save = useMutation({
    mutationFn: (v: Values) => {
      const body = {
        supplierId: v.supplierId,
        warehouseId: v.warehouseId,
        expectedOn: v.expectedOn || null,
        note: v.note || null,
        items: v.items.map((i) => ({
          variantId: i.variantId,
          quantity: Number(i.quantity),
          unitCost: i.unitCost,
          taxRate: i.taxRate,
        })),
      };
      return order
        ? api.patch<PurchaseOrderDto>(`/purchase-orders/${order.id}`, body)
        : api.post<PurchaseOrderDto>('/purchase-orders', body, {
            idempotencyKey: idempotencyKey.current,
          });
    },
    onSuccess: async (saved) => {
      await refreshPurchases(queryClient);
      onSaved(saved);
    },
  });

  const submit = useSingleFlight(save.mutateAsync);

  // Selects render their options late; without this the saved value would show as blank.
  if (suppliers.isLoading || warehouses.isLoading) return <p className="text-sm">Loading…</p>;
  const loadError = suppliers.error ?? warehouses.error;
  if (loadError) return <ErrorState message={errorMessage(loadError)} />;
  const supplierInactive =
    order && !suppliers.data?.some((s) => s.id === order.supplierId) ? order : null;

  const errors = formState.errors;
  return (
    <form className="space-y-6" noValidate onSubmit={handleSubmit((v) => submit(v))}>
      {save.error ? <ErrorState message={errorMessage(save.error)} /> : null}
      <Card>
        <CardContent className="grid gap-4 pt-5 md:grid-cols-2">
          <Field label="Supplier" htmlFor="supplierId" error={errors.supplierId?.message}>
            <Select id="supplierId" {...register('supplierId')}>
              <option value="">Select…</option>
              {supplierInactive ? (
                <option value={supplierInactive.supplierId}>
                  {supplierInactive.supplierName} (inactive)
                </option>
              ) : null}
              {suppliers.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Deliver to warehouse"
            htmlFor="warehouseId"
            error={errors.warehouseId?.message}
          >
            <Select id="warehouseId" {...register('warehouseId')}>
              <option value="">Select…</option>
              {warehouses.data?.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Expected delivery" htmlFor="expectedOn" error={errors.expectedOn?.message}>
            <Input id="expectedOn" type="date" {...register('expectedOn')} />
          </Field>
          <Field label="Note" htmlFor="note" error={errors.note?.message}>
            <Input id="note" {...register('note')} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <div className="space-y-2 p-4">
          <VariantSearch
            excludeIds={fields.map((f) => f.variantId)}
            onAdd={(v) =>
              append(
                {
                  variantId: v.variantId,
                  sku: v.sku,
                  label: v.label,
                  quantity: '1',
                  // No cost on record: leave it blank so a free order is never saved by accident.
                  unitCost: compareDecimal(v.costPrice, '0') === 0 ? '' : v.costPrice,
                  taxRate: '0',
                },
                { focusName: `items.${fields.length}.quantity` },
              )
            }
          />
          <FieldError message={errors.items?.message ?? errors.items?.root?.message} />
        </div>
        {fields.length ? (
          <Table>
            <THead>
              <TR>
                <TH>Product</TH>
                <TH className="w-28">Quantity</TH>
                <TH className="w-36">Unit cost</TH>
                <TH className="w-24">Tax %</TH>
                <TH className="text-right">Line total</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {fields.map((f, i) => (
                <TR key={f.id}>
                  <TD>
                    <span className="font-medium text-slate-900">{f.label}</span>
                    <span className="block font-mono text-xs text-slate-500">{f.sku}</span>
                  </TD>
                  {(['quantity', 'unitCost', 'taxRate'] as const).map((name) => (
                    <TD key={name} className="align-top">
                      <Input
                        aria-label={`${{ quantity: 'Quantity', unitCost: 'Unit cost', taxRate: 'Tax percent' }[name]} of ${f.label}`}
                        inputMode={name === 'quantity' ? 'numeric' : 'decimal'}
                        aria-invalid={!!errors.items?.[i]?.[name]}
                        {...register(`items.${i}.${name}`)}
                      />
                      <FieldError message={errors.items?.[i]?.[name]?.message} />
                    </TD>
                  ))}
                  <TD className="whitespace-nowrap text-right tabular-nums">
                    {lineTotals[i] ? formatMoney(lineTotals[i], currency) : '—'}
                  </TD>
                  <TD className="text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove ${f.label}`}
                      onClick={() => remove(i)}
                    >
                      Remove
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        ) : null}
        <p className="border-t border-slate-100 p-4 text-right font-semibold tabular-nums">
          Total including tax: {total ? formatMoney(total, currency) : '—'}
        </p>
      </Card>

      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : order ? 'Save changes' : 'Save as draft'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
