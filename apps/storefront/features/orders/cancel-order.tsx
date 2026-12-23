'use client';

import { Button } from '@zylvexa/ui';
import { useState, useTransition } from 'react';
import { FormMessage } from '@/components/form-message';
import type { FormResult } from '@/lib/form-result';
import { cancelOrder } from './actions';

/** Asks once more before cancelling, because it cannot be undone. */
export function CancelOrder({ id }: { id: string }) {
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<FormResult>({});
  const [pending, start] = useTransition();
  const cancel = () =>
    start(async () => {
      setResult(
        await cancelOrder(id).catch(() => ({
          error: 'The order could not be cancelled. Try again.',
        })),
      );
      setAsking(false);
    });
  return (
    <div className="space-y-2">
      <FormMessage result={result} />
      {asking ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Cancel this order?</span>
          <Button size="sm" variant="destructive" disabled={pending} onClick={cancel}>
            Yes, cancel it
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => setAsking(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <Button variant="outline" onClick={() => setAsking(true)}>
          Cancel order
        </Button>
      )}
    </div>
  );
}
