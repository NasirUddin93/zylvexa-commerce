'use client';

import type { CustomerOrderDto } from '@zylvexa/contracts';
import { Button } from '@zylvexa/ui';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FormMessage } from '@/components/form-message';
import { LocalTime } from '@/components/local-time';
import { useSubmit } from '@/components/use-submit';
import { payOrder } from './actions';

const REFRESH_MS = 5_000;
/** After this many times the shopper can still press the button or reload. */
const REFRESHES = 12;

/** What the shopper has to know or do about paying an order online. */
export function OnlinePayment({
  order: { id, canPay, payment, paymentStatus, paymentDueAt },
  returned,
}: {
  order: Pick<CustomerOrderDto, 'id' | 'canPay' | 'payment' | 'paymentStatus' | 'paymentDueAt'>;
  /** The shopper has just come back from the payment page. */
  returned: boolean;
}) {
  const waiting = returned && payment?.status === 'PENDING';
  const { result, pending, onSubmit } = useSubmit(() => payOrder(id));

  if (paymentStatus !== 'UNPAID') {
    return returned && paymentStatus === 'PAID' ? (
      <Notice tone="good">Thank you! Your payment has arrived.</Notice>
    ) : null;
  }
  if (payment?.status === 'REVIEW') {
    return (
      <Notice tone="warning">
        The store has to check your payment before it can prepare the order. Please contact the
        store and do not pay again.
      </Notice>
    );
  }
  if (!canPay) return null;
  return (
    <Notice tone="warning">
      <form method="post" onSubmit={onSubmit} className="space-y-3">
        <p>
          {waiting ? (
            <>
              <AutoRefresh />
              We are waiting for the result of your payment. If you have paid, do not pay again:
              this page shows it as soon as we know.
            </>
          ) : (
            <>
              {payment?.status === 'FAILED' ? 'The last payment did not go through. ' : null}
              Pay
              {paymentDueAt ? (
                <>
                  {' '}
                  before <LocalTime iso={paymentDueAt} />
                </>
              ) : null}
              , or the order will be cancelled.
            </>
          )}
        </p>
        <FormMessage result={result} />
        <Button type="submit" variant={waiting ? 'outline' : 'default'} disabled={pending}>
          {pending ? 'Opening the payment page…' : waiting ? 'Back to the payment page' : 'Pay now'}
        </Button>
      </form>
    </Notice>
  );
}

function Notice({ tone, children }: { tone: 'good' | 'warning'; children: React.ReactNode }) {
  const colors =
    tone === 'good'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
      : 'border-amber-200 bg-amber-50 text-amber-900';
  return (
    <div role="status" className={`rounded-md border p-4 text-sm ${colors}`}>
      {children}
    </div>
  );
}

/** Loads the page again for a minute: providers can take a moment to confirm a payment. */
function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    let left = REFRESHES;
    const timer = setInterval(() => {
      if (left-- > 0) router.refresh();
      else clearInterval(timer);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
