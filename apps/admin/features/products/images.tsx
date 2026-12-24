'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ProductDto } from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';

export function ProductImages({ product, canEdit }: { product: ProductDto; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState('');
  const [alt, setAlt] = useState('');
  const path = `/products/${product.id}/images`;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['products'] });
  const add = useMutation({
    mutationFn: (_: void) =>
      api.post(path, {
        url: url.trim(),
        alt: alt.trim() || undefined,
        // Last, but the API accepts at most 100.
        position: Math.min(100, Math.max(-1, ...product.images.map((i) => i.position)) + 1),
      }),
    onSuccess: () => {
      setUrl('');
      setAlt('');
      return refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`${path}/${id}`),
    onSuccess: refresh,
  });
  const submit = useSingleFlight(add.mutateAsync);
  const error = add.error ?? remove.error;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Images</CardTitle>
        <CardDescription>
          {product.images.length
            ? 'The online store shows the first one in its lists.'
            : 'No images yet.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <ErrorState message={errorMessage(error)} /> : null}
        {product.images.length ? (
          <ul className="flex flex-wrap gap-4">
            {product.images.map((image) => (
              <li key={image.id} className="w-36 space-y-1 text-center">
                <img
                  src={image.url}
                  alt={image.alt ?? product.name}
                  className="h-36 w-36 rounded-md border border-slate-200 object-contain"
                />
                {canEdit ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={remove.isPending}
                    onClick={() => confirm('Remove this image?') && remove.mutate(image.id)}
                  >
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {canEdit && product.images.length < 20 ? (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Input
              aria-label="Image address"
              placeholder="https://… address of the image"
              type="url"
              required
              maxLength={1024}
              className="max-w-md"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <Input
              aria-label="Image description"
              placeholder="Description for blind shoppers"
              maxLength={200}
              className="max-w-xs"
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={add.isPending}>
              Add image
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
