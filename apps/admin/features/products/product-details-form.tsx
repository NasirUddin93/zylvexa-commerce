'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type BrandDto,
  type CategoryDto,
  PRODUCT_STATUSES,
  type ProductDto,
} from '@zylvexa/contracts';
import { ErrorState, Field, Input, LoadingState, Select, Textarea } from '@zylvexa/ui';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormCard } from '@/components/form-card';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { changesFrom } from '@/lib/changes';
import { taxRate } from './shared';

const schema = z.object({
  name: z.string().trim().min(1, 'Required').max(200),
  slug: z
    .string()
    .trim()
    .max(220)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, digits and single hyphens'),
  status: z.enum(PRODUCT_STATUSES),
  categoryId: z.string(),
  brandId: z.string(),
  taxRate,
  description: z.string().max(20_000),
});
type Values = z.infer<typeof schema>;

/** Edits everything about a product except its variants and images. */
export function ProductDetailsForm({
  product,
  onDone,
}: {
  product: ProductDto;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<CategoryDto[]>('/categories'),
  });
  const brands = useQuery({
    queryKey: ['brands'],
    queryFn: () => api.get<BrandDto[]>('/brands'),
  });
  const saved: Values = {
    name: product.name,
    slug: product.slug,
    status: product.status,
    categoryId: product.category?.id ?? '',
    brandId: product.brand?.id ?? '',
    taxRate: product.taxRate,
    description: product.description ?? '',
  };
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: saved,
  });
  const save = useMutation({
    mutationFn: (v: Values) => {
      const { categoryId, brandId, ...rest } = changesFrom(saved, v);
      return api.patch<ProductDto>(`/products/${product.id}`, {
        ...rest,
        ...(categoryId === undefined ? {} : { categoryId: categoryId || null }),
        ...(brandId === undefined ? {} : { brandId: brandId || null }),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      onDone();
    },
  });
  const submit = useSingleFlight(save.mutateAsync);

  // Selects render their options late; without this the saved value would show as blank.
  if (categories.isLoading || brands.isLoading) return <LoadingState />;
  const loadError = categories.error ?? brands.error;
  if (loadError) return <ErrorState message={errorMessage(loadError)} />;

  const { errors, isDirty } = formState;
  return (
    <FormCard
      title="Edit product"
      error={save.error}
      duplicate="Another product already uses this web address"
      submitLabel="Save changes"
      isPending={save.isPending}
      disabled={!isDirty}
      onSubmit={handleSubmit((v) => submit(v))}
      onCancel={onDone}
    >
      <Field label="Name" htmlFor="name" error={errors.name?.message}>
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
          {/* Archiving also switches off the variants, so it has its own button. */}
          {PRODUCT_STATUSES.filter((s) => s !== 'ARCHIVED' || product.status === s).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
      </Field>
      <Field label="Tax rate (%)" htmlFor="taxRate" error={errors.taxRate?.message}>
        <Input id="taxRate" inputMode="decimal" {...register('taxRate')} />
      </Field>
      <Field
        label="Web address (changing it breaks old links)"
        htmlFor="slug"
        error={errors.slug?.message}
      >
        <Input id="slug" className="font-mono text-xs" {...register('slug')} />
      </Field>
      <div className="md:col-span-3">
        <Field label="Description" htmlFor="description" error={errors.description?.message}>
          <Textarea id="description" {...register('description')} />
        </Field>
      </div>
    </FormCard>
  );
}
