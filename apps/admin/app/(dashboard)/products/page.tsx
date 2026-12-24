'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, PRODUCT_STATUSES, type ProductDto } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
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
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { CreateProductForm } from '@/features/products/create-product-form';
import { STATUS_VARIANT } from '@/features/products/shared';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';
import { humanize } from '@/lib/format';

export default function ProductsPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const query = useQuery({
    queryKey: ['products', page, search, status],
    queryFn: () => api.list<ProductDto>('/products', { page, search, status }),
    placeholderData: keepPreviousData,
  });
  const archive = useMutation({
    mutationFn: (id: string) => api.delete(`/products/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['products'] }),
  });

  return (
    <>
      <PageHeader
        title="Products"
        description="Catalog shared by POS and the online store"
        actions={
          can(PERMISSIONS.PRODUCTS_CREATE) && !creating ? (
            <Button onClick={() => setCreating(true)}>New product</Button>
          ) : null
        }
      />
      {creating ? <CreateProductForm onDone={() => setCreating(false)} /> : null}
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-3">
          <Input
            aria-label="Search products"
            placeholder="Search by name, SKU or barcode"
            className="max-w-sm"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            aria-label="Status"
            className="w-44"
            value={status}
            onChange={(e) => (setStatus(e.target.value), setPage(1))}
          >
            <option value="">All except archived</option>
            {PRODUCT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        </div>
        {archive.error ? <ErrorState message={errorMessage(archive.error)} /> : null}
        {query.isLoading ? (
          <LoadingState />
        ) : query.error ? (
          <ErrorState message={errorMessage(query.error)} />
        ) : !query.data?.items.length ? (
          <div className="p-4">
            <EmptyState
              title="No products found"
              description="Create your first product to start selling."
            />
          </div>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Product</TH>
                <TH>SKU</TH>
                <TH>Price</TH>
                <TH>Category</TH>
                <TH>Status</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {query.data.items.map((p) => (
                <TR key={p.id}>
                  <TD className="font-medium text-slate-900">
                    <Link className="hover:underline" href={`/products/${p.id}`}>
                      {p.name}
                    </Link>
                  </TD>
                  <TD className="font-mono text-xs">{p.variants.map((v) => v.sku).join(', ')}</TD>
                  <TD>
                    {p.variants[0] ? formatMoney(p.variants[0].price, p.variants[0].currency) : '—'}
                  </TD>
                  <TD>{p.category?.name ?? '—'}</TD>
                  <TD>
                    <Badge variant={STATUS_VARIANT[p.status]}>{p.status}</Badge>
                  </TD>
                  <TD className="text-right">
                    {can(PERMISSIONS.PRODUCTS_DELETE) && p.status !== 'ARCHIVED' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => confirm(`Archive ${p.name}?`) && archive.mutate(p.id)}
                      >
                        Archive
                      </Button>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination meta={query.data?.meta} onPage={setPage} />
      </Card>
    </>
  );
}
