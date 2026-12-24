import { ProviderUnavailableError } from '../../common/errors/provider-unavailable.error';
import { Injectable, Logger } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { eachItem } from '../../common/utils/each-item';
import { PrismaService } from '../../database/prisma.service';
import { PAYMENT_GRACE_MS } from '../orders/order-state';
import { OrderWorkflowService } from '../orders/order-workflow.service';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const BATCH = 100;

const ago = (ms: number) => new Date(Date.now() - ms);

/** Not checked since `date`. */
const uncheckedSince = (date: Date) => ({ OR: [{ checkedAt: null }, { checkedAt: { lt: date } }] });

/**
 * Finds out what callbacks did not tell: they can be late, lost or impossible to deliver. The
 * worker runs it every minute. Every step locks and reads again, so overlapping runs are harmless.
 */
@Injectable()
export class PaymentReconcilerService {
  private readonly logger = new Logger(PaymentReconcilerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly workflow: OrderWorkflowService,
  ) {}

  async run() {
    return {
      cancelled: await this.cancelUnpaid(),
      payments: await this.checkPayments(),
      refunds: await this.checkRefunds(),
    };
  }

  /**
   * Cancels orders that were not paid in time, which makes their stock available again. The
   * provider is asked one last time, and while it does not answer the order waits, for a day.
   */
  async cancelUnpaid(): Promise<number> {
    const where = {
      paymentMethod: 'ONLINE',
      paymentStatus: 'UNPAID',
      status: 'PENDING',
      paymentDueAt: { lt: ago(PAYMENT_GRACE_MS) },
      // Money of an unclear amount has arrived, so staff decide.
      attempts: { none: { status: 'REVIEW' } },
    } satisfies Prisma.OrderWhereInput;
    const due = await this.prisma.order.findMany({
      where,
      select: {
        id: true,
        tenantId: true,
        paymentDueAt: true,
        attempts: { where: { status: { not: 'SUCCEEDED' } } },
      },
      orderBy: { paymentDueAt: 'asc' },
      take: BATCH,
    });
    const cancelled = await eachItem(
      due,
      this.logger,
      async ({ id, tenantId, paymentDueAt, attempts }) => {
        try {
          for (const attempt of attempts) await this.payments.check(attempt);
        } catch (err) {
          const waited = paymentDueAt! < ago(24 * HOUR_MS);
          if (!(err instanceof ProviderUnavailableError) || !waited) throw err;
        }
        return this.prisma.transaction(async (tx) => {
          const order = await this.workflow.lock(tx, tenantId, id);
          if (!(await tx.order.count({ where: { ...where, id } }))) return false;
          await this.workflow.transition(tx, order, 'CANCELLED', 'SYSTEM', 'Not paid in time');
          return true;
        });
      },
    );
    if (cancelled > 0) this.logger.log(`Cancelled ${cancelled} unpaid order(s)`);
    return cancelled;
  }

  /** Open attempts every few minutes; attempts that ended without money hourly, for a day. */
  async checkPayments(): Promise<number> {
    const due = await this.prisma.payment.findMany({
      where: {
        OR: [
          {
            status: 'PENDING',
            createdAt: { lt: ago(5 * MINUTE_MS) },
            AND: uncheckedSince(ago(5 * MINUTE_MS)),
          },
          {
            status: { in: ['FAILED', 'EXPIRED'] },
            createdAt: { gt: ago(24 * HOUR_MS), lt: ago(HOUR_MS) },
            // Without a page nobody can have paid.
            redirectUrl: { not: null },
            AND: uncheckedSince(ago(HOUR_MS)),
          },
        ],
      },
      orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } },
      take: BATCH,
    });
    return eachItem(due, this.logger, (attempt) => this.payments.check(attempt).then(() => true));
  }

  async checkRefunds(): Promise<number> {
    const due = await this.prisma.refund.findMany({
      where: { status: 'PENDING', reference: { not: null }, AND: uncheckedSince(ago(HOUR_MS)) },
      orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } },
      take: BATCH,
    });
    return eachItem(due, this.logger, (refund) => this.refunds.check(refund).then(() => true));
  }
}
