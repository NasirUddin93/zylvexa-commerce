import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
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
import { InvitationsService } from '../tenants/invitations.service';
import { NotificationLogService } from './notification-log.service';
import { templates } from './templates';

type Outcome = 'sent' | 'skipped';

/**
 * Sends transactional emails. Tokens are generated here (not stored in the outbox or the job),
 * and delivery is idempotent per outbox event via notification_logs.
 */
@Processor(QUEUES.EMAIL, { concurrency: 5 })
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly tokens: UserTokensService,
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
        const token = await this.tokens.issue(user.id, 'PASSWORD_RESET');
        message = {
          to: user.email,
          template: 'reset-password',
          ...templates.resetPassword(user.name, `${base}/reset-password?token=${token}`),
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
      case 'order.status_changed': {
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
        const mail =
          type === 'order.placed'
            ? templates.orderPlaced(
                store,
                order.number,
                formatMoney(order.total.toFixed(), order.currency),
                order.items.map((i) => `${i.quantity} × ${i.productName} (${i.variantName})`),
              )
            : templates.orderStatus(store, order.number, payload.status as OrderStatus);
        if (!mail) return 'skipped';
        message = { to: order.customer.email, template: type.replace(/[._]/g, '-'), ...mail };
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
