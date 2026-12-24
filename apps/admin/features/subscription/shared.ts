import {
  type BillingInterval,
  type PlanLimit,
  type PlanLimitsDto,
  type SubscriptionStatus,
} from '@zylvexa/contracts';

export const STATUS: Record<
  SubscriptionStatus,
  { label: string; variant: 'success' | 'warning' | 'danger' }
> = {
  TRIALING: { label: 'Free trial', variant: 'success' },
  ACTIVE: { label: 'Active', variant: 'success' },
  PAST_DUE: { label: 'Payment late', variant: 'warning' },
  SUSPENDED: { label: 'Ended', variant: 'danger' },
  CANCELLED: { label: 'Cancelled', variant: 'danger' },
};

export const PER: Record<BillingInterval, string> = { MONTH: 'month', YEAR: 'year' };

export const LIMITS: Record<PlanLimit, { label: string; one: string; many: string }> = {
  branches: { label: 'Active branches', one: 'branch', many: 'branches' },
  users: { label: 'Users and open invitations', one: 'user', many: 'users' },
  products: { label: 'Products, without archived ones', one: 'product', many: 'products' },
  domains: { label: 'Domains of your own', one: 'domain of your own', many: 'domains of your own' },
};

export function limitText(limits: PlanLimitsDto, key: PlanLimit): string {
  const limit = limits[key];
  const { one, many } = LIMITS[key];
  if (limit === null) return `Unlimited ${many}`;
  if (limit === 0) return `No ${many}`;
  return `${limit.toLocaleString('en')} ${limit === 1 ? one : many}`;
}

export const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { dateStyle: 'long' });
