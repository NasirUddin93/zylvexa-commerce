import { Injectable, Logger } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { eachItem } from '../../common/utils/each-item';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { EntitlementsService, type Subscription } from './entitlements.service';
import {
  type SubscriptionNotice,
  SubscriptionNoticesService,
} from './subscription-notices.service';
import { SubscriptionPaymentsService } from './subscription-payments.service';
import { addDays, GRACE_DAYS, RENEWAL_DAYS, TRIAL_NOTICE_DAYS } from './subscription-state';
import { SubscriptionsService } from './subscriptions.service';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const BATCH = 100;

const ago = (ms: number) => new Date(Date.now() - ms);

/**
 * Makes renewal invoices, sends the emails and looks for payments that nobody told us about. The
 * worker runs it every minute. Limits and the read-only mode do not depend on it.
 */
@Injectable()
export class SubscriptionLifecycleService {
  private readonly logger = new Logger(SubscriptionLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly subscriptions: SubscriptionsService,
    private readonly payments: SubscriptionPaymentsService,
    private readonly notices: SubscriptionNoticesService,
  ) {}

  async run() {
    // Payments first: nobody should get a warning about money that has arrived.
    const payments = await this.checkPayments();
    const replaced = await this.voidOverdue();
    const now = new Date();
    const paid = { isTrial: false, cancelAtPeriodEnd: false };
    const graceStart = addDays(now, -GRACE_DAYS);

    const renewals = await this.each(
      {
        ...paid,
        periodEnd: { gt: graceStart, lte: addDays(now, RENEWAL_DAYS) },
        OR: [{ lastNotice: null }, { invoices: { none: { status: 'OPEN' } } }],
      },
      async (tx, s) => {
        if (!s.invoices.length) await this.subscriptions.invoiceRenewal(tx, s);
        if (!s.lastNotice) await this.notify(tx, s, 'ENDING');
      },
    );
    const trials = await this.each(
      {
        isTrial: true,
        cancelAtPeriodEnd: false,
        lastNotice: null,
        periodEnd: { gt: now, lte: addDays(now, TRIAL_NOTICE_DAYS) },
      },
      (tx, s) => this.notify(tx, s, 'ENDING'),
    );
    const late = await this.each(
      { ...paid, lastNotice: 'ENDING', periodEnd: { gt: graceStart, lte: now } },
      (tx, s) => this.notify(tx, s, 'PAST_DUE'),
    );
    const ended = await this.each(
      {
        AND: [
          { OR: [{ lastNotice: null }, { lastNotice: { not: 'ENDED' } }] },
          {
            OR: [
              { ...paid, periodEnd: { lte: graceStart } },
              { isTrial: true, periodEnd: { lte: now } },
              { cancelAtPeriodEnd: true, periodEnd: { lte: now } },
            ],
          },
        ],
      },
      (tx, s) => this.notify(tx, s, 'ENDED'),
    );
    return { payments, replaced, renewals, trials, late, ended };
  }

  /** Finds the subscriptions, then handles each under its lock if it still matches. */
  private async each(
    where: Prisma.TenantSubscriptionWhereInput,
    handle: (tx: Tx, s: Subscription) => Promise<unknown>,
  ): Promise<number> {
    const rows = await this.prisma.tenantSubscription.findMany({
      where: { ...where, tenant: { status: 'ACTIVE' } },
      select: { tenantId: true },
      orderBy: { periodEnd: 'asc' },
      take: BATCH,
    });
    return eachItem(
      rows.map(({ tenantId }) => ({ id: tenantId, tenantId })),
      this.logger,
      ({ tenantId }) =>
        this.prisma.transaction(async (tx) => {
          const s = await this.entitlements.lock(tx, tenantId);
          if (!(await tx.tenantSubscription.count({ where: { AND: [where, { tenantId }] } }))) {
            return false;
          }
          await handle(tx, s);
          return true;
        }),
    );
  }

  private async notify(tx: Tx, s: Subscription, notice: SubscriptionNotice): Promise<void> {
    await this.notices.notice(tx, s.tenantId, notice);
    await tx.tenantSubscription.update({
      where: { tenantId: s.tenantId },
      data: { lastNotice: notice },
    });
  }

  /** Invoices that were asked for but not paid in time. Someone may be paying one right now. */
  private async voidOverdue(): Promise<number> {
    const { count } = await this.prisma.subscriptionInvoice.updateMany({
      where: {
        status: 'OPEN',
        kind: { not: 'RENEWAL' },
        dueAt: { lt: new Date() },
        payments: { none: { status: { in: ['PENDING', 'REVIEW'] } } },
      },
      data: { status: 'VOID' },
    });
    return count;
  }

  /** Open attempts every few minutes; failed ones hourly, for a day. */
  private async checkPayments(): Promise<number> {
    const unchecked = (ms: number) => ({
      OR: [{ checkedAt: null }, { checkedAt: { lt: ago(ms) } }],
    });
    const due = await this.prisma.subscriptionPayment.findMany({
      where: {
        OR: [
          {
            status: 'PENDING',
            createdAt: { lt: ago(5 * MINUTE_MS) },
            AND: unchecked(5 * MINUTE_MS),
          },
          {
            status: 'FAILED',
            createdAt: { gt: ago(24 * HOUR_MS), lt: ago(HOUR_MS) },
            redirectUrl: { not: null },
            AND: unchecked(HOUR_MS),
          },
        ],
      },
      orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } },
      take: BATCH,
    });
    return eachItem(due, this.logger, (attempt) => this.payments.check(attempt).then(() => true));
  }
}
