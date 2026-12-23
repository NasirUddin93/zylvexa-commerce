'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, type PermissionKey, type PurchaseOrderDto } from '@zylvexa/contracts';
import { Button, Card, CardContent, ErrorState, Field, Input } from '@zylvexa/ui';
import { useState } from 'react';
import { useCan } from '@/hooks/use-me';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { refreshPurchases } from './shared';

interface Action {
  path: 'submit' | 'approve' | 'reject' | 'cancel' | 'close';
  label: string;
  permission: PermissionKey;
  statuses: PurchaseOrderDto['status'][];
  /** Shown before running; these actions also accept a reason. */
  confirm?: string;
  primary?: boolean;
}

const MANAGE = PERMISSIONS.PURCHASES_MANAGE;
const APPROVE = PERMISSIONS.PURCHASES_APPROVE;

const ACTIONS: Action[] = [
  {
    path: 'submit',
    label: 'Submit for approval',
    permission: MANAGE,
    statuses: ['DRAFT'],
    primary: true,
  },
  {
    path: 'approve',
    label: 'Approve',
    permission: APPROVE,
    statuses: ['PENDING_APPROVAL'],
    primary: true,
  },
  {
    path: 'reject',
    label: 'Send back to draft',
    permission: APPROVE,
    statuses: ['PENDING_APPROVAL'],
    confirm: 'The order goes back to draft so it can be corrected.',
  },
  {
    path: 'close',
    label: 'Close order',
    permission: MANAGE,
    statuses: ['PARTIALLY_RECEIVED'],
    confirm: 'The remaining products can no longer be received. This cannot be undone.',
  },
  {
    path: 'cancel',
    label: 'Cancel order',
    permission: MANAGE,
    statuses: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'],
    confirm: 'The order will be cancelled. This cannot be undone.',
  },
];

/** Status buttons for one order; the API re-checks both permission and status. */
export function OrderActions({ order }: { order: PurchaseOrderDto }) {
  const can = useCan();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const run = useMutation({
    mutationFn: (a: Action) =>
      api.post(
        `/purchase-orders/${order.id}/${a.path}`,
        a.confirm && reason.trim() ? { reason: reason.trim() } : {},
      ),
    // Also refresh after a failure: someone else may have changed the order.
    onSettled: async () => {
      setConfirming(null);
      setReason('');
      await refreshPurchases(queryClient);
    },
  });
  const start = useSingleFlight(run.mutateAsync);
  const available = ACTIONS.filter((a) => a.statuses.includes(order.status) && can(a.permission));

  return (
    <div className="mb-6 space-y-3 empty:hidden">
      {run.error ? <ErrorState message={errorMessage(run.error)} /> : null}
      {confirming ? (
        <Card>
          <CardContent className="space-y-3 pt-5">
            <p className="text-sm">{confirming.confirm}</p>
            <Field label="Reason (optional)" htmlFor="actionReason">
              <Input
                id="actionReason"
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            <div className="flex gap-2">
              <Button
                variant={confirming.path === 'reject' ? 'default' : 'destructive'}
                disabled={run.isPending}
                onClick={() => start(confirming)}
              >
                {confirming.label}
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(null)}>
                Go back
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : available.length ? (
        <div className="flex flex-wrap gap-2">
          {available.map((a) => (
            <Button
              key={a.path}
              variant={a.primary ? 'default' : 'outline'}
              disabled={run.isPending}
              onClick={() => (a.confirm ? setConfirming(a) : start(a))}
            >
              {a.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
