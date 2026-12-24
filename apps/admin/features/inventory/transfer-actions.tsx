'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, type StockTransferDto, type WarehouseDto } from '@zylvexa/contracts';
import { Button, Card, CardContent, ErrorState, Field, Input } from '@zylvexa/ui';
import { useState } from 'react';
import { QuantityForm } from '@/features/purchases/quantity-form';
import { useIdempotentPost } from '@/hooks/use-idempotent-post';
import { useCan } from '@/hooks/use-me';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';

/**
 * Sending and cancelling belong to the warehouse the goods come from, receiving to the one they go
 * to. The API checks the same.
 */
export function TransferActions({ transfer }: { transfer: StockTransferDto }) {
  const can = useCan();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'receive' | 'cancel' | null>(null);
  const [reason, setReason] = useState('');
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  // Also after a failure: someone else may have changed the transfer.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['inventory'] });
  const path = `/inventory/transfers/${transfer.id}`;
  const dispatch = useIdempotentPost(`${path}/dispatch`, { onSettled: refresh });
  const cancel = useMutation({
    mutationFn: (_: void) => api.post(`${path}/cancel`, { reason: reason.trim() || undefined }),
    onSettled: () => {
      setMode(null);
      setReason('');
      return refresh();
    },
  });
  const confirmCancel = useSingleFlight(cancel.mutateAsync);

  const worksAt = (id: string) => !!warehouses.data?.some((w) => w.id === id);
  const isDraft = transfer.status === 'DRAFT';
  const isMoving = transfer.status === 'IN_TRANSIT' || transfer.status === 'PARTIALLY_RECEIVED';
  if (!can(PERMISSIONS.INVENTORY_TRANSFER)) return null;
  const isSender = worksAt(transfer.sourceWarehouseId);
  const isReceiver = worksAt(transfer.destinationWarehouseId);
  const error = dispatch.error ?? cancel.error;

  return (
    <div className="mb-6 space-y-3 empty:hidden">
      {error ? <ErrorState message={errorMessage(error)} /> : null}
      {mode === 'receive' && isMoving ? (
        <QuantityForm
          title="Receive goods"
          description={`Adds stock to ${transfer.destinationWarehouseName}. Enter what really arrived; the rest stays on the way.`}
          maxLabel="On the way"
          lines={transfer.items.map((i) => ({ ...i, max: i.quantity - i.receivedQuantity }))}
          prefill
          submitLabel="Receive into stock"
          path={`${path}/receive`}
          onDone={() => setMode(null)}
        />
      ) : mode === 'cancel' && (isDraft || isMoving) ? (
        <Card>
          <CardContent className="space-y-3 pt-5">
            <p className="text-sm">
              {isDraft
                ? 'The draft will be cancelled. No stock has moved.'
                : `Everything that has not been received goes back into stock at ${transfer.sourceWarehouseName}. If goods were lost, record a stock adjustment there afterwards.`}{' '}
              This cannot be undone.
            </p>
            <Field label="Reason (optional)" htmlFor="cancelReason">
              <Input
                id="cancelReason"
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            <div className="flex gap-2">
              <Button
                variant="destructive"
                disabled={cancel.isPending}
                onClick={() => confirmCancel()}
              >
                Cancel transfer
              </Button>
              <Button variant="ghost" onClick={() => setMode(null)}>
                Go back
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (isDraft && isSender) || (isMoving && (isSender || isReceiver)) ? (
        <div className="flex flex-wrap gap-2">
          {isDraft ? (
            <Button disabled={dispatch.isPending} onClick={() => dispatch.submit({})}>
              Send goods
            </Button>
          ) : null}
          {isMoving && isReceiver ? (
            <Button onClick={() => setMode('receive')}>Receive goods</Button>
          ) : null}
          {isSender ? (
            <Button variant="outline" onClick={() => setMode('cancel')}>
              Cancel transfer
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
