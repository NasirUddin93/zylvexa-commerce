import type { OrderStatus, OrderTimelineEntryDto } from '@zylvexa/contracts';
import { Badge, type BadgeProps } from '@zylvexa/ui';
import { LocalTime } from '@/components/local-time';

const STATUS: Record<OrderStatus, { label: string; variant: BadgeProps['variant'] }> = {
  PENDING: { label: 'Waiting for confirmation', variant: 'warning' },
  CONFIRMED: { label: 'Confirmed', variant: 'secondary' },
  PROCESSING: { label: 'Being prepared', variant: 'secondary' },
  READY_TO_SHIP: { label: 'Ready to ship', variant: 'secondary' },
  SHIPPED: { label: 'On its way', variant: 'default' },
  DELIVERED: { label: 'Delivered', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'danger' },
  FAILED: { label: 'Delivery failed', variant: 'danger' },
  RETURNED: { label: 'Returned', variant: 'secondary' },
  PARTIALLY_RETURNED: { label: 'Partly returned', variant: 'secondary' },
};

export function StatusBadge({
  status,
  canPay = false,
}: {
  status: OrderStatus;
  /** The order waits for the customer, not for the store. */
  canPay?: boolean;
}) {
  const { label, variant } = canPay
    ? { label: 'Waiting for payment', variant: 'warning' as const }
    : STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

/** Everything that happened to an order so far, the latest first. */
export function Timeline({ entries }: { entries: OrderTimelineEntryDto[] }) {
  return (
    <ol className="space-y-3 border-l-2 border-slate-200 pl-4 text-sm">
      {[...entries].reverse().map(({ status, at }, i) => (
        <li key={`${status}-${at}`}>
          <span className={i === 0 ? 'block font-semibold' : 'block'}>{STATUS[status].label}</span>
          <span className="text-slate-500">
            <LocalTime iso={at} />
          </span>
        </li>
      ))}
    </ol>
  );
}
