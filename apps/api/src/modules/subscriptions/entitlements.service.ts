import { HttpStatus, Injectable } from '@nestjs/common';
import { type Prisma, type SubscriptionPlan } from '@prisma/client';
import { PLAN_LIMITS, type PlanLimit, type PlanLimitsDto } from '@zylvexa/contracts';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService, type Tx } from '../../database/prisma.service';
import {
  addDays,
  isReadOnly,
  subscriptionState,
  TRIAL_DAYS,
  TRIAL_PLAN,
} from './subscription-state';

export const subscriptionInclude = {
  plan: true,
  nextPlan: true,
  invoices: { where: { status: 'OPEN' }, include: { plan: true } },
} satisfies Prisma.TenantSubscriptionInclude;

export type Subscription = Prisma.TenantSubscriptionGetPayload<{
  include: typeof subscriptionInclude;
}>;

const NOUNS: Record<PlanLimit, [one: string, many: string]> = {
  branches: ['active branch', 'active branches'],
  users: ['user', 'users'],
  products: ['product', 'products'],
  domains: ['domain of your own', 'domains of your own'],
};

export const subscriptionInactive = () =>
  new AppException(
    'SUBSCRIPTION_INACTIVE',
    'The subscription of this business has ended, so it can only be viewed. The owner can renew it under Subscription',
    HttpStatus.PAYMENT_REQUIRED,
  );

export const planLimits = (p: SubscriptionPlan): PlanLimitsDto => ({
  branches: p.maxBranches,
  users: p.maxUsers,
  products: p.maxProducts,
  domains: p.maxDomains,
});

/** The limits that `usage` is over. */
export const exceededLimits = (limits: PlanLimitsDto, usage: Record<PlanLimit, number>) =>
  PLAN_LIMITS.filter((key) => limits[key] !== null && usage[key] > limits[key]);

/** What the subscription of a business allows. Services ask before they add something limited. */
@Injectable()
export class EntitlementsService {
  constructor(private readonly prisma: PrismaService) {}

  async startTrial(tx: Tx, tenantId: string): Promise<void> {
    const plan = await tx.subscriptionPlan.findUniqueOrThrow({ where: { code: TRIAL_PLAN } });
    await tx.tenantSubscription.create({
      data: { tenantId, planId: plan.id, periodEnd: addDays(new Date(), TRIAL_DAYS) },
    });
  }

  /** Reads the subscription under its lock, so that changes and new things wait for each other. */
  async lock(tx: Tx, tenantId: string): Promise<Subscription> {
    await tx.$queryRaw`
      SELECT tenant_id FROM tenant_subscriptions WHERE tenant_id = ${tenantId}::uuid FOR UPDATE`;
    return tx.tenantSubscription.findUniqueOrThrow({
      where: { tenantId },
      include: subscriptionInclude,
    });
  }

  /**
   * The limits in force. A lower plan that was chosen but has not started counts already.
   * Otherwise a business could choose it, grow, and stay above its limits.
   */
  limits(s: Subscription): PlanLimitsDto {
    const plans = [s.plan, s.nextPlan, ...s.invoices.map((i) => i.plan)].filter((p) => !!p);
    const lowest = (key: PlanLimit) => {
      const values = plans.map((p) => planLimits(p)[key]).filter((v) => v !== null);
      return values.length ? Math.min(...values) : null;
    };
    return {
      branches: lowest('branches'),
      users: lowest('users'),
      products: lowest('products'),
      domains: lowest('domains'),
    };
  }

  /** What counts against the limits. Inactive branches, suspended staff and archived products do not. */
  async usage(
    tenantId: string,
    client: Tx | PrismaService = this.prisma,
  ): Promise<Record<PlanLimit, number>> {
    const invited = { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } };
    return {
      branches: await client.branch.count({ where: { tenantId, isActive: true } }),
      users:
        (await client.tenantMembership.count({ where: { tenantId, status: 'ACTIVE' } })) +
        (await client.invitation.count({ where: { tenantId, ...invited } })),
      products: await client.product.count({
        where: { tenantId, status: { not: 'ARCHIVED' } },
      }),
      domains: await client.tenantDomain.count({ where: { tenantId } }),
    };
  }

  /** Call in the transaction that adds one, before adding it. */
  async assertRoom(tx: Tx, tenantId: string, key: PlanLimit): Promise<void> {
    const subscription = await this.lock(tx, tenantId);
    if (isReadOnly(subscriptionState(subscription).status)) throw subscriptionInactive();
    const allowed = this.limits(subscription)[key];
    if (allowed === null) return;
    const used = (await this.usage(tenantId, tx))[key];
    if (used < allowed) return;
    const [one, many] = NOUNS[key];
    const amount = allowed === 0 ? `no ${many}` : `${allowed} ${allowed === 1 ? one : many}`;
    throw new AppException(
      'PLAN_LIMIT_REACHED',
      `Your subscription plan includes ${amount}. Choose a larger plan to add more`,
      HttpStatus.FORBIDDEN,
      [{ limit: key, allowed, used }],
    );
  }
}
