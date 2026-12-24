'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type WarehouseDto, type WarehouseLocationDto } from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  LoadingState,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, ApiClientError, errorMessage } from '@/lib/api-client';

/** Shelves and other places inside one warehouse. */
export function WarehouseLocations({
  warehouse,
  canManage,
  onClose,
}: {
  warehouse: WarehouseDto;
  canManage: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const path = `/warehouses/${warehouse.id}/locations`;
  const queryKey = ['warehouses', warehouse.id, 'locations'];
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const locations = useQuery({ queryKey, queryFn: () => api.get<WarehouseLocationDto[]>(path) });
  const add = useMutation({
    mutationFn: (_: void) =>
      api.post(path, { code: code.trim(), description: description.trim() || undefined }),
    onSuccess: () => {
      setCode('');
      setDescription('');
      return queryClient.invalidateQueries({ queryKey });
    },
  });
  const submit = useSingleFlight(add.mutateAsync);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Locations in {warehouse.name}</CardTitle>
        <CardDescription>
          A list of your shelves and racks. Stock is counted per warehouse, not per location.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {locations.isLoading ? <LoadingState /> : null}
        {locations.error ? <ErrorState message={errorMessage(locations.error)} /> : null}
        {locations.data?.length ? (
          <ul className="grid gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {locations.data.map((l) => (
              <li key={l.id} className="py-1">
                <span className="font-mono text-xs font-semibold">{l.code}</span>{' '}
                <span className="text-slate-600">{l.description}</span>
              </li>
            ))}
          </ul>
        ) : locations.data ? (
          <p className="text-sm text-slate-500">No locations yet.</p>
        ) : null}
        {add.error ? (
          <ErrorState
            message={
              add.error instanceof ApiClientError && add.error.code === 'CONFLICT'
                ? 'This warehouse already has a location with this code'
                : errorMessage(add.error)
            }
          />
        ) : null}
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {canManage ? (
            <>
              <Input
                aria-label="Location code"
                placeholder="Code, e.g. A-01"
                required
                maxLength={40}
                className="max-w-40"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <Input
                aria-label="Location description"
                placeholder="Description"
                maxLength={255}
                className="max-w-xs"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <Button type="submit" disabled={add.isPending}>
                Add location
              </Button>
            </>
          ) : null}
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
