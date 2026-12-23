'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type CustomerDto, type CustomerStatus } from '@zylvexa/contracts';
import { Button, Card, CardContent, ErrorState } from '@zylvexa/ui';
import { useState } from 'react';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';

/** Switches a customer's account off or on. */
export function CustomerAccess({ customer }: { customer: CustomerDto }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const update = useMutation({
    mutationFn: (status: CustomerStatus) => api.patch(`/customers/${customer.id}`, { status }),
    onSuccess: () => setConfirming(false),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['customers'] }),
  });
  const save = useSingleFlight(update.mutateAsync);
  const active = customer.status === 'ACTIVE';

  return (
    <div className="mb-6 space-y-3">
      {update.error ? <ErrorState message={errorMessage(update.error)} /> : null}
      {active && confirming ? (
        <Card>
          <CardContent className="space-y-3 pt-5">
            <p className="text-sm">
              {customer.name} will be signed out everywhere and will not be able to sign in or
              order. Orders already placed stay as they are. You can enable the account again.
            </p>
            <div className="flex gap-2">
              <Button
                variant="destructive"
                disabled={update.isPending}
                onClick={() => save('DISABLED')}
              >
                Disable account
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>
                Go back
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Button
          variant="outline"
          disabled={update.isPending}
          onClick={() => (active ? setConfirming(true) : save('ACTIVE'))}
        >
          {active ? 'Disable account' : 'Enable account'}
        </Button>
      )}
    </div>
  );
}
