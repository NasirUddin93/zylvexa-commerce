import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { type Job } from 'bullmq';
import { PERMISSIONS } from '@zylvexa/contracts';
import { PrismaService } from '../../database/prisma.service';
import { MailService } from '../../infrastructure/mail/mail.service';
import { type OutboxJobData } from '../../infrastructure/outbox/outbox.events';
import { DeadLetterService } from '../../infrastructure/queue/dead-letter.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { NotificationLogService } from './notification-log.service';
import { templates } from './templates';

interface LowStockPayload {
  warehouseId: string;
  variantId: string;
  sku: string;
  available: number;
  threshold: number;
}

/** Notifies members who manage stock when a variant crosses its low-stock threshold. */
@Processor(QUEUES.INVENTORY_ALERT, { concurrency: 5 })
export class InventoryAlertProcessor extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly logs: NotificationLogService,
    private readonly deadLetter: DeadLetterService,
  ) {
    super();
  }

  async process(job: Job<OutboxJobData<LowStockPayload>>): Promise<number> {
    const { eventId, tenantId, payload } = job.data;
    // Tenant-scoped job: every query is filtered by the event's tenant.
    if (!tenantId) return 0;
    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: payload.warehouseId, tenantId },
    });
    if (!warehouse) return 0;

    const recipients = await this.prisma.tenantMembership.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
        roles: {
          some: {
            role: { permissions: { some: { permission: { key: PERMISSIONS.INVENTORY_ADJUST } } } },
          },
        },
        OR: [
          { roles: { some: { role: { allBranches: true } } } },
          { branches: { some: { branchId: warehouse.branchId } } },
        ],
      },
      select: { user: { select: { email: true } } },
    });

    let sent = 0;
    for (const { user } of recipients) {
      if (await this.logs.alreadySent(eventId, user.email)) continue;
      await this.mail.send({
        to: user.email,
        ...templates.lowStock(payload.sku, warehouse.name, payload.available, payload.threshold),
      });
      await this.logs.record({
        eventId,
        tenantId,
        channel: 'EMAIL',
        template: 'low-stock',
        recipient: user.email,
        status: 'SENT',
      });
      sent++;
    }
    return sent;
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<OutboxJobData> | undefined, error: Error): Promise<void> {
    if (!job || !this.deadLetter.isFinalAttempt(job)) return;
    await this.deadLetter.capture(QUEUES.INVENTORY_ALERT, job, error);
  }
}
