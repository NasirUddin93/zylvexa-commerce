'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type BrandDto,
  type CategoryDto,
  PRODUCT_STATUSES,
  type ProductDto,
} from '@zylvexa/contracts';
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
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { money, taxRate } from './shared';

const schema = z.object({
  name: z.string().trim().min(1, 'Required').max(200),
  description: z.string().max(20000).optional(),
  status: z.enum(PRODUCT_STATUSES),
  categoryId: z.string().optional(),
  brandId: z.string().optional(),
  taxRate,
  trackInventory: z.boolean(),
  sku: z.string().trim().min(1, 'Required').max(64),
  barcode: z.string().trim().max(64).optional(),
  price: money,
  costPrice: money,
  lowStockThreshold: z.coerce.number().int().min(0),
});
type Values = z.input<typeof schema>;

export function CreateProductForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<CategoryDto[]>('/categories'),
  });
  const brands = useQuery({ queryKey: ['brands'], queryFn: () => api.get<BrandDto[]>('/brands') });
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      status: 'ACTIVE',
      taxRate: '0',
      costPrice: '0',
      lowStockThreshold: 0,
      trackInventory: true,
    },
  });
  const mutation = useMutation({
    mutationFn: (v: z.output<typeof schema>) =>
      api.post<ProductDto>('/products', {
        name: v.name,
        description: v.description || undefined,
        status: v.status,
        categoryId: v.categoryId || undefined,
        brandId: v.brandId || undefined,
        taxRate: v.taxRate,
        trackInventory: v.trackInventory,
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
    onSuccess: async (product) => {
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      // More variants and images are added there.
      router.push(`/products/${product.id}`);
    },
  });
  const submit = useSingleFlight(mutation.mutateAsync);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>New product</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 md:grid-cols-3"
          onSubmit={handleSubmit((v) => submit(schema.parse(v)))}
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
          <Field label="Brand" htmlFor="brandId">
            <Select id="brandId" {...register('brandId')}>
              <option value="">— None —</option>
              {brands.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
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
          <label className="flex items-center gap-2 text-sm md:col-span-3">
            <input type="checkbox" {...register('trackInventory')} />
            Count the stock of this product. Switch it off for services; it cannot be changed later.
          </label>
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
