'use client';

import { type MeDto, PERMISSIONS } from '@zylvexa/contracts';
import { cn } from '@zylvexa/ui';
import Link from 'next/link';
import { formatDay } from '@/features/subscription/shared';

const NOTICE_MS = 3 * 24 * 3600 * 1000;

/** Tells everybody in the business why something will soon stop working, or already has. */
export function SubscriptionBanner({ tenant }: { tenant: NonNullable<MeDto['activeTenant']> }) {
  const { status, periodEnd, readOnlyFrom } = tenant.subscription;
  let text: string;
  if (status === 'SUSPENDED' || status === 'CANCELLED') {
    text = 'The subscription has ended. You can view everything, but not change it.';
  } else if (status === 'PAST_DUE') {
    text = `The subscription payment is late. From ${formatDay(readOnlyFrom)} this business can only be viewed.`;
  } else if (status === 'TRIALING' && new Date(periodEnd).getTime() - Date.now() < NOTICE_MS) {
    text = `The free trial ends on ${formatDay(periodEnd)}.`;
  } else return null;

  const ended = status === 'SUSPENDED' || status === 'CANCELLED';
  return (
    <p
      role="status"
      className={cn(
        'px-4 py-2 text-sm md:px-6 print:hidden',
        ended ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900',
      )}
    >
      {text}{' '}
      {tenant.permissions.includes(PERMISSIONS.SUBSCRIPTION_MANAGE) ? (
        <Link className="font-medium underline" href="/subscription">
          Open Subscription
        </Link>
      ) : (
        'Ask the owner to pay for it.'
      )}
    </p>
  );
}
