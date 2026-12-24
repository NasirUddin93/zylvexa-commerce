'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, type ProductDto } from '@zylvexa/contracts';
import { Badge, Button, Card, CardContent, ErrorState, LoadingState } from '@zylvexa/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Detail } from '@/components/detail';
import { PageHeader } from '@/components/page-header';
import { ProductImages } from '@/features/products/images';
import { ProductDetailsForm } from '@/features/products/product-details-form';
import { STATUS_VARIANT } from '@/features/products/shared';
import { ProductVariants } from '@/features/products/variants';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const canEdit = can(PERMISSIONS.PRODUCTS_UPDATE);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const query = useQuery({
    queryKey: ['products', 'one', id],
    queryFn: () => api.get<ProductDto>(`/products/${id}`),
  });
  const archive = useMutation({
    mutationFn: () => api.delete(`/products/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['products'] }),
  });

  if (query.isLoading) return <LoadingState />;
  if (!query.data) {
    return (
      <div className="space-y-4">
        <ErrorState message={errorMessage(query.error)} />
        <Link className="text-sm underline" href="/products">
          Back to products
        </Link>
      </div>
    );
  }
  const product = query.data;

  return (
    <>
      <Link className="text-sm text-slate-500 hover:underline" href="/products">
        ← Products
      </Link>
      <PageHeader
        title={product.name}
        actions={
          editing ? null : (
            <>
              {can(PERMISSIONS.PRODUCTS_DELETE) && product.status !== 'ARCHIVED' ? (
                <Button
                  variant="outline"
                  disabled={archive.isPending}
                  onClick={() => confirm(`Archive ${product.name}?`) && archive.mutate()}
                >
                  Archive
                </Button>
              ) : null}
              {canEdit ? <Button onClick={() => setEditing(true)}>Edit</Button> : null}
            </>
          )
        }
      />
      {archive.error ? <ErrorState message={errorMessage(archive.error)} /> : null}
      {product.status === 'ACTIVE' && !product.variants.some((v) => v.isActive) ? (
        <p className="mb-6 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This product cannot be sold, because none of its variants is on sale.
        </p>
      ) : null}
      {editing ? (
        <ProductDetailsForm product={product} onDone={() => setEditing(false)} />
      ) : (
        <Card className="mb-6">
          <CardContent className="space-y-4 pt-5">
            <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
              <Detail label="Status">
                <Badge variant={STATUS_VARIANT[product.status]}>{product.status}</Badge>
              </Detail>
              <Detail label="Category">{product.category?.name ?? '—'}</Detail>
              <Detail label="Brand">{product.brand?.name ?? '—'}</Detail>
              <Detail label="Tax rate">{product.taxRate}%</Detail>
              <Detail label="Stock">{product.trackInventory ? 'Counted' : 'Not counted'}</Detail>
              <Detail label="Web address">
                <code className="text-xs">/products/{product.slug}</code>
              </Detail>
            </dl>
            {product.description ? (
              <p className="whitespace-pre-line text-sm text-slate-700">{product.description}</p>
            ) : null}
          </CardContent>
        </Card>
      )}
      <ProductVariants product={product} canEdit={canEdit} />
      <ProductImages product={product} canEdit={canEdit} />
    </>
  );
}
