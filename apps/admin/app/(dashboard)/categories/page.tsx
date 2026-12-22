'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CategoryDto, PERMISSIONS } from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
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
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';

export default function CategoriesPage() {
  const can = useCan();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<CategoryDto[]>('/categories'),
  });
  const create = useMutation({
    mutationFn: () => api.post('/categories', { name, parentId: parentId || undefined }),
    onSuccess: () => {
      setName('');
      return queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/categories/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['categories'] }),
  });
  const names = new Map(categories.data?.map((c) => [c.id, c.name]));

  return (
    <>
      <PageHeader title="Categories" />
      {can(PERMISSIONS.CATEGORIES_MANAGE) ? (
        <Card className="mb-6">
          <CardContent className="pt-5">
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => (e.preventDefault(), create.mutate())}
            >
              <Input
                aria-label="Category name"
                placeholder="Category name"
                className="max-w-xs"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Select
                aria-label="Parent category"
                className="max-w-xs"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                <option value="">No parent</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Button type="submit" disabled={create.isPending}>
                Add category
              </Button>
            </form>
            {create.error || remove.error ? (
              <div className="mt-3">
                <ErrorState message={errorMessage(create.error ?? remove.error)} />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
      <Card>
        {categories.isLoading ? (
          <LoadingState />
        ) : !categories.data?.length ? (
          <div className="p-4">
            <EmptyState title="No categories yet" />
          </div>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Slug</TH>
                <TH>Parent</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {categories.data.map((c) => (
                <TR key={c.id}>
                  <TD className="font-medium">{c.name}</TD>
                  <TD className="font-mono text-xs">{c.slug}</TD>
                  <TD>{c.parentId ? names.get(c.parentId) : '—'}</TD>
                  <TD className="text-right">
                    {can(PERMISSIONS.CATEGORIES_MANAGE) ? (
                      <Button size="sm" variant="ghost" onClick={() => remove.mutate(c.id)}>
                        Delete
                      </Button>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
