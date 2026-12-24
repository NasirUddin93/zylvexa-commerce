import {
  type BillingInterval,
  type PlanChange,
  type SubscriptionStateDto,
  type SubscriptionStatus,
} from '@zylvexa/contracts';
import {
  addDecimal,
  compareDecimal,
  currencyScale,
  shareOfDecimal,
  subtractDecimal,
} from '@zylvexa/shared-utils';

const DAY_MS = 24 * 3600 * 1000;

export const TRIAL_DAYS = 14;
/** New businesses try this plan. */
export const TRIAL_PLAN = 'BUSINESS';
/** After a paid period, everything keeps working for this long. A trial has no such time. */
export const GRACE_DAYS = 7;
/** The renewal invoice is made this long before the period ends. */
export const RENEWAL_DAYS = 7;
export const TRIAL_NOTICE_DAYS = 3;
/** Time to pay an invoice that was asked for. The credit of an upgrade shrinks every day. */
export const NEW_INVOICE_DAYS = 7;
export const UPGRADE_INVOICE_DAYS = 1;

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

/** The same day of a later month, or its last day: 31 January + 1 month is 28 or 29 February. */
export function addInterval(date: Date, interval: BillingInterval): Date {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + (interval === 'YEAR' ? 12 : 1));
  const last = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0));
  result.setUTCDate(Math.min(day, last.getUTCDate()));
  return result;
}

export interface SubscriptionDates {
  isTrial: boolean;
  periodEnd: Date;
  cancelAtPeriodEnd: boolean;
}

/** Nobody stores the status: it follows from the dates, also when no worker runs. */
export function subscriptionState(s: SubscriptionDates, now = new Date()) {
  const { periodEnd } = s;
  const hasGrace = !s.isTrial && !s.cancelAtPeriodEnd;
  const readOnlyFrom = hasGrace ? addDays(periodEnd, GRACE_DAYS) : periodEnd;
  let status: SubscriptionStatus;
  if (now < periodEnd) status = s.isTrial ? 'TRIALING' : 'ACTIVE';
  else if (now < readOnlyFrom) status = 'PAST_DUE';
  else status = s.cancelAtPeriodEnd ? 'CANCELLED' : 'SUSPENDED';
  return { status, periodEnd, readOnlyFrom };
}

export const isReadOnly = (status: SubscriptionStatus) =>
  status === 'SUSPENDED' || status === 'CANCELLED';

export const toStateDto = (state: ReturnType<typeof subscriptionState>): SubscriptionStateDto => ({
  status: state.status,
  periodEnd: state.periodEnd.toISOString(),
  readOnlyFrom: state.readOnlyFrom.toISOString(),
});

/** What is left at `now` of periods that were paid for. */
export function remainingCredit(
  periods: { price: string; start: Date; end: Date }[],
  now: Date,
  currency: string,
): string {
  const scale = currencyScale(currency);
  const seconds = (ms: number) => Math.floor(ms / 1000);
  return periods.reduce((sum, { price, start, end }) => {
    const left = Math.max(0, end.getTime() - Math.max(now.getTime(), start.getTime()));
    const whole = seconds(end.getTime() - start.getTime());
    return addDecimal(sum, shareOfDecimal(price, seconds(left), whole, scale), scale);
  }, '0');
}

interface Choice {
  position: number;
  interval: BillingInterval;
  price: string;
}

/**
 * What choosing `target` does. Only time that is paid for is worth a credit, and an amount that is
 * too small for the payment provider waits for the renewal, like every change to less.
 */
export function planChange(
  current: Omit<Choice, 'price'> & { status: SubscriptionStatus },
  target: Choice,
  credit: string,
  minCharge: string,
): PlanChange {
  if (current.status !== 'ACTIVE') return 'PAY';
  const samePlan = target.position === current.position;
  if (samePlan && target.interval === current.interval) return 'KEEP';
  const isMore = target.position > current.position || (samePlan && target.interval === 'YEAR');
  const enough = compareDecimal(subtractDecimal(target.price, credit), minCharge) >= 0;
  return isMore && enough ? 'UPGRADE' : 'AT_RENEWAL';
}
