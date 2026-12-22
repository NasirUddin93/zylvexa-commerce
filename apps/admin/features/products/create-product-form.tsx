'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BrandDto, type CategoryDto, PRODUCT_STATUSES } from '@zylvexa/contracts';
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
  Textarea,
} from '@zylvexa/ui';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api, errorMessage } from '@/lib/api-client';

const money = z
  .string()
  .trim()
  .regex(/^\d{1,15}(\.\d{1,4})?$/, 'Use a number like 1250.00');

const schema = z.object({
  name: z.string().trim().min(1, 'Required').max(200),
  description: z.string().max(20000).optional(),
  status: z.enum(PRODUCT_STATUSES),
  categoryId: z.string().optional(),
  taxRate: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/, 'Percent, e.g. 15'),
  sku: z.string().trim().min(1, 'Required').max(64),
  barcode: z.string().trim().max(64).optional(),
  price: money,
  costPrice: money,
  lowStockThreshold: z.coerce.number().int().min(0),
});
type Values = z.input<typeof schema>;

export function CreateProductForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<CategoryDto[]>('/categories'),
  });
  useQuery({ queryKey: ['brands'], queryFn: () => api.get<BrandDto[]>('/brands') });
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { status: 'ACTIVE', taxRate: '0', costPrice: '0', lowStockThreshold: 0 },
  });
  const mutation = useMutation({
    mutationFn: (v: z.output<typeof schema>) =>
      api.post('/products', {
        name: v.name,
        description: v.description || undefined,
        status: v.status,
        categoryId: v.categoryId || undefined,
        taxRate: v.taxRate,
        variants: [
          {
            sku: v.sku,
            barcode: v.barcode || undefined,
            name: 'Default',
            price: v.price,
            costPrice: v.costPrice,
            lowStockThreshold: v.lowStockThreshold,
          },
        ],
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      onDone();
    },
  });

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>New product</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 md:grid-cols-3"
          onSubmit={handleSubmit((v) => mutation.mutate(schema.parse(v)))}
          noValidate
        >
          {mutation.error ? (
            <div className="md:col-span-3">
              <ErrorState message={errorMessage(mutation.error)} />
            </div>
          ) : null}
          <Field label="Name" htmlFor="name" error={formState.errors.name?.message}>
            <Input id="name" {...register('name')} />
          </Field>
          <Field label="Category" htmlFor="categoryId">
            <Select id="categoryId" {...register('categoryId')}>
              <option value="">— None —</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="status">
            <Select id="status" {...register('status')}>
              {PRODUCT_STATUSES.filter((s) => s !== 'ARCHIVED').map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label="SKU" htmlFor="sku" error={formState.errors.sku?.message}>
            <Input id="sku" {...register('sku')} />
          </Field>
          <Field label="Barcode" htmlFor="barcode" error={formState.errors.barcode?.message}>
            <Input id="barcode" {...register('barcode')} />
          </Field>
          <Field label="Tax rate (%)" htmlFor="taxRate" error={formState.errors.taxRate?.message}>
            <Input id="taxRate" inputMode="decimal" {...register('taxRate')} />
          </Field>
          <Field label="Selling price" htmlFor="price" error={formState.errors.price?.message}>
            <Input id="price" inputMode="decimal" {...register('price')} />
          </Field>
          <Field label="Cost price" htmlFor="costPrice" error={formState.errors.costPrice?.message}>
            <Input id="costPrice" inputMode="decimal" {...register('costPrice')} />
          </Field>
          <Field
            label="Low-stock threshold"
            htmlFor="lowStockThreshold"
            error={formState.errors.lowStockThreshold?.message}
          >
            <Input
              id="lowStockThreshold"
              type="number"
              min={0}
              {...register('lowStockThreshold')}
            />
          </Field>
          <div className="md:col-span-3">
            <Field label="Description" htmlFor="description">
              <Textarea id="description" {...register('description')} />
            </Field>
          </div>
          <div className="flex gap-2 md:col-span-3">
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving…' : 'Create product'}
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
