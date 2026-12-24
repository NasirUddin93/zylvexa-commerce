'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ProductDto, type VariantDto } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormCard } from '@/components/form-card';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api } from '@/lib/api-client';
import { changesFrom } from '@/lib/changes';
import { formatOptions, money, parseOptions } from './shared';

const schema = z.object({
  name: z.string().trim().min(1, 'Required').max(200),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/, 'Letters, digits, dots, hyphens and underscores'),
  barcode: z.union([
    z.literal(''),
    z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]{4,64}$/, '4 to 64 letters, digits or hyphens'),
  ]),
  price: money,
  costPrice: money,
  lowStockThreshold: z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, 'Whole number')
    .refine((v) => Number(v) <= 1_000_000, 'At most 1,000,000'),
  options: z
    .string()
    .trim()
    .refine((v) => parseOptions(v) !== null, 'Write it like Size: L, Color: Red'),
  isActive: z.boolean(),
});
type Values = z.infer<typeof schema>;

function VariantForm({
  product,
  variant,
  onDone,
}: {
  product: ProductDto;
  variant?: VariantDto;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const saved: Values = {
    name: variant?.name ?? '',
    sku: variant?.sku ?? '',
    barcode: variant?.barcode ?? '',
    price: variant?.price ?? '',
    costPrice: variant?.costPrice ?? '0',
    lowStockThreshold: String(variant?.lowStockThreshold ?? 0),
    options: formatOptions(variant?.attributes ?? {}),
    isActive: variant?.isActive ?? true,
  };
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: saved,
  });
  const save = useMutation({
    mutationFn: (v: Values) => {
      const { barcode, lowStockThreshold, options, ...rest } = variant ? changesFrom(saved, v) : v;
      const body = {
        ...rest,
        ...(barcode === undefined ? {} : { barcode: barcode || null }),
        ...(lowStockThreshold === undefined
          ? {}
          : { lowStockThreshold: Number(lowStockThreshold) }),
        ...(options === undefined ? {} : { attributes: parseOptions(options) ?? {} }),
      };
      const path = `/products/${product.id}/variants`;
      return variant ? api.patch(`${path}/${variant.id}`, body) : api.post(path, body);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      ]);
      onDone();
    },
  });
  const submit = useSingleFlight(save.mutateAsync);

  const { errors, isDirty } = formState;
  const fields: { name: keyof Omit<Values, 'isActive'>; label: string; decimal?: boolean }[] = [
    { name: 'name', label: 'Name, e.g. Large / Red' },
    { name: 'sku', label: 'SKU' },
    { name: 'barcode', label: 'Barcode' },
    { name: 'price', label: 'Selling price', decimal: true },
    { name: 'costPrice', label: 'Cost price', decimal: true },
    { name: 'lowStockThreshold', label: 'Low-stock threshold', decimal: true },
    { name: 'options', label: 'Options, e.g. Size: L, Color: Red' },
  ];
  return (
    <FormCard
      title={variant ? `Edit ${variant.name}` : 'New variant'}
      description={
        variant ? 'A new price applies to new sales only. Past sales keep theirs.' : undefined
      }
      error={save.error}
      duplicate="Another variant already uses this SKU or barcode"
      submitLabel={variant ? 'Save changes' : 'Add variant'}
      isPending={save.isPending}
      disabled={!isDirty}
      onSubmit={handleSubmit((v) => submit(v))}
      onCancel={onDone}
    >
      {fields.map((f) => (
        <Field
          key={f.name}
          label={f.label}
          htmlFor={`variant-${f.name}`}
          error={errors[f.name]?.message}
        >
          <Input
            id={`variant-${f.name}`}
            inputMode={f.decimal ? 'decimal' : undefined}
            {...register(f.name)}
          />
        </Field>
      ))}
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <input type="checkbox" {...register('isActive')} />
        On sale
      </label>
    </FormCard>
  );
}

export function ProductVariants({ product, canEdit }: { product: ProductDto; canEdit: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const variant = product.variants.find((v) => v.id === editing);

  return (
    <>
      {editing === 'new' || variant ? (
        <VariantForm
          key={editing}
          product={product}
          variant={variant}
          onDone={() => setEditing(null)}
        />
      ) : null}
      <Card className="mb-6">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Variants</CardTitle>
          {canEdit && !editing ? (
            <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
              Add variant
            </Button>
          ) : null}
        </CardHeader>
        <Table>
          <THead>
            <TR>
              <TH>Variant</TH>
              <TH>SKU</TH>
              <TH>Barcode</TH>
              <TH className="text-right">Price</TH>
              <TH className="text-right">Cost</TH>
              <TH className="text-right">Low stock at</TH>
              <TH>Status</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {product.variants.map((v) => (
              <TR key={v.id}>
                <TD>
                  <span className="font-medium text-slate-900">{v.name}</span>
                  <span className="block text-xs text-slate-500">
                    {formatOptions(v.attributes)}
                  </span>
                </TD>
                <TD className="font-mono text-xs">{v.sku}</TD>
                <TD className="font-mono text-xs">{v.barcode ?? '—'}</TD>
                <TD className="whitespace-nowrap text-right tabular-nums">
                  {formatMoney(v.price, v.currency)}
                </TD>
                <TD className="whitespace-nowrap text-right tabular-nums">
                  {v.costPrice === null ? '—' : formatMoney(v.costPrice, v.currency)}
                </TD>
                <TD className="text-right tabular-nums">{v.lowStockThreshold}</TD>
                <TD>
                  {v.isActive ? (
                    <Badge variant="success">On sale</Badge>
                  ) : (
                    <Badge>Not on sale</Badge>
                  )}
                </TD>
                <TD className="text-right">
                  {canEdit ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit ${v.name}`}
                      onClick={() => setEditing(v.id)}
                    >
                      Edit
                    </Button>
                  ) : null}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </>
  );
}
