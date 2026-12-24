import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type Prisma, type SubscriptionInvoice } from '@prisma/client';
import { type OrderStatus } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { type Job } from 'bullmq';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { MailService } from '../../infrastructure/mail/mail.service';
import { type OutboxJobData } from '../../infrastructure/outbox/outbox.events';
import { DeadLetterService } from '../../infrastructure/queue/dead-letter.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { UserTokensService } from '../auth/user-tokens.service';
import { CustomerPasswordResetsService } from '../customers/customer-password-resets.service';
import { type SubscriptionNotice } from '../subscriptions/subscription-notices.service';
import { subscriptionState } from '../subscriptions/subscription-state';
import { invoiceNumber } from '../subscriptions/subscription.mapper';
import { InvitationsService } from '../tenants/invitations.service';
import { NotificationLogService } from './notification-log.service';
import { templates } from './templates';

type Outcome = 'sent' | 'skipped';

/**
 * Sends transactional emails. Tokens are generated here (not stored in the outbox or the job),
 * and delivery is idempotent per outbox event via notification_logs. Anyone can ask for a link to
 * someone else's address, so each address gets only a few per hour. The last one keeps working.
 */
@Processor(QUEUES.EMAIL, { concurrency: 5 })
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly tokens: UserTokensService,
    private readonly customerResets: CustomerPasswordResetsService,
    private readonly invitations: InvitationsService,
    private readonly logs: NotificationLogService,
    private readonly config: AppConfigService,
    private readonly deadLetter: DeadLetterService,
  ) {
    super();
  }

  async process(job: Job<OutboxJobData>): Promise<Outcome> {
    const { eventId, type, payload, tenantId } = job.data;
    if (await this.logs.alreadySent(eventId)) return 'skipped';
    const base = this.config.get('APP_PUBLIC_URL');

    let message: {
      to: string;
      subject: string;
      text: string;
      html: string;
      template: string;
    } | null = null;
    switch (type) {
      case 'user.registered':
      case 'user.verification_requested': {
        const user = await this.prisma.user.findUnique({ where: { id: String(payload.userId) } });
        if (!user || user.emailVerifiedAt) return 'skipped';
        if (await this.logs.isFlooded('verify-email', user.email)) return 'skipped';
        const token = await this.tokens.issue(user.id, 'EMAIL_VERIFICATION');
        message = {
          to: user.email,
          template: 'verify-email',
          ...templates.verifyEmail(user.name, `${base}/verify-email?token=${token}`),
        };
        break;
      }
      case 'user.password_reset_requested': {
        const user = await this.prisma.user.findUnique({ where: { id: String(payload.userId) } });
        if (!user || user.status !== 'ACTIVE') return 'skipped';
        if (await this.logs.isFlooded('reset-password', user.email)) return 'skipped';
        const token = await this.tokens.issue(user.id, 'PASSWORD_RESET');
        message = {
          to: user.email,
          template: 'reset-password',
          ...templates.resetPassword(user.name, `${base}/reset-password?token=${token}`),
        };
        break;
      }
      case 'customer.password_reset_requested': {
        const customer =
          tenantId &&
          (await this.prisma.customer.findFirst({
            where: { id: String(payload.customerId), tenantId, status: 'ACTIVE' },
            include: { tenant: { select: { name: true } } },
          }));
        if (!customer) return 'skipped';
        if (await this.logs.isFlooded('customer-reset-password', customer.email)) return 'skipped';
        const token = await this.customerResets.issue(tenantId, customer.id);
        const { protocol } = new URL(base);
        message = {
          to: customer.email,
          template: 'customer-reset-password',
          ...templates.customerResetPassword(
            customer.tenant.name,
            customer.name,
            `${protocol}//${String(payload.storeHost)}/reset-password?token=${token}`,
          ),
        };
        break;
      }
      case 'invitation.created': {
        const issued = await this.invitations.issueToken(String(payload.invitationId));
        if (!issued) return 'skipped';
        message = {
          to: issued.email,
          template: 'invitation',
          ...templates.invitation(
            issued.tenantName,
            `${base}/accept-invitation?token=${issued.token}`,
          ),
        };
        break;
      }
      case 'order.placed':
      case 'order.status_changed':
      case 'order.refunded':
      case 'order.return_decided': {
        // Tenant-scoped job: an order is only ever read together with the event's tenant.
        const order =
          tenantId &&
          (await this.prisma.order.findFirst({
            where: { id: String(payload.orderId), tenantId },
            include: {
              items: { orderBy: { id: 'asc' } },
              customer: { select: { email: true, tenant: { select: { name: true } } } },
            },
          }));
        if (!order) return 'skipped';
        const store = order.customer.tenant.name;
        const money = (value: Prisma.Decimal) => formatMoney(value.toFixed(), order.currency);
        let mail: ReturnType<typeof templates.orderStatus>;
        if (type === 'order.placed') {
          mail = templates.orderPlaced(
            store,
            order.number,
            money(order.total),
            order.items.map((i) => `${i.quantity} × ${i.productName} (${i.variantName})`),
            order.paymentMethod,
          );
        } else if (type === 'order.refunded') {
          const refund = await this.prisma.refund.findFirst({
            where: { id: String(payload.refundId), tenantId, orderId: order.id },
          });
          mail = refund && templates.orderRefunded(store, order.number, money(refund.amount));
        } else if (type === 'order.return_decided') {
          const found = await this.prisma.orderReturn.findFirst({
            where: { id: String(payload.returnId), tenantId, orderId: order.id },
          });
          mail =
            found &&
            templates.returnDecided(store, order.number, found.status !== 'REJECTED', found.reply);
        } else {
          const status = payload.status as OrderStatus;
          const parcel =
            status === 'SHIPPED'
              ? await this.prisma.shipment.findFirst({
                  where: {
                    tenantId,
                    orderId: order.id,
                    status: { in: ['IN_TRANSIT', 'DELIVERED'] },
                  },
                  orderBy: { id: 'desc' },
                })
              : null;
          mail = templates.orderStatus(store, order.number, status, parcel ?? undefined);
        }
        if (!mail) return 'skipped';
        message = { to: order.customer.email, template: type.replace(/[._]/g, '-'), ...mail };
        break;
      }
      case 'subscription.paid':
      case 'subscription.notice': {
        const user = await this.prisma.user.findUnique({ where: { id: String(payload.userId) } });
        const subscription =
          tenantId &&
          (await this.prisma.tenantSubscription.findUnique({
            where: { tenantId },
            include: { tenant: { select: { name: true, timezone: true } } },
          }));
        if (user?.status !== 'ACTIVE' || !subscription) return 'skipped';
        const { name: business, timezone } = subscription.tenant;
        const day = (date: Date) =>
          date.toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: timezone });
        const about = (i: SubscriptionInvoice) => ({
          number: invoiceNumber(i.number),
          plan: i.planName,
          total: formatMoney(i.total.toFixed(), i.currency),
        });
        let mail: ReturnType<typeof templates.subscriptionPaid>;
        if (type === 'subscription.paid') {
          const invoice = await this.prisma.subscriptionInvoice.findFirst({
            where: { id: String(payload.invoiceId), tenantId, status: 'PAID' },
          });
          if (!invoice) return 'skipped';
          const link = `${base}/subscription/invoices/${invoice.id}?business=${tenantId}`;
          mail = templates.subscriptionPaid(
            business,
            about(invoice),
            day(invoice.periodEnd!),
            link,
          );
        } else {
          // Paid or cancelled since: the warning is no longer true.
          if (subscription.lastNotice !== payload.notice) return 'skipped';
          const invoice = await this.prisma.subscriptionInvoice.findFirst({
            where: { tenantId, status: 'OPEN' },
          });
          const { periodEnd, readOnlyFrom } = subscriptionState(subscription);
          mail = templates.subscriptionNotice(
            business,
            payload.notice as SubscriptionNotice,
            {
              isTrial: subscription.isTrial,
              periodEnd: day(periodEnd),
              readOnlyFrom: day(readOnlyFrom),
              invoice: invoice ? about(invoice) : undefined,
            },
            `${base}/subscription?business=${tenantId}`,
          );
        }
        message = { to: user.email, template: type.replace(/[._]/g, '-'), ...mail };
        break;
      }
      default:
        this.logger.warn(`Unhandled email event type ${type}`);
        return 'skipped';
    }

    const { template, ...mail } = message;
    await this.mail.send(mail);
    await this.logs.record({
      eventId,
      tenantId,
      channel: 'EMAIL',
      template,
      recipient: mail.to,
      status: 'SENT',
    });
    return 'sent';
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<OutboxJobData> | undefined, error: Error): Promise<void> {
    if (!job || !this.deadLetter.isFinalAttempt(job)) return;
    await this.deadLetter.capture(QUEUES.EMAIL, job, error);
  }
}
