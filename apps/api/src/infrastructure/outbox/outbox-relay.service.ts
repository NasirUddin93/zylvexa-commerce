import { InjectQueue } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Queue } from 'bullmq';
import { PrismaService } from '../../database/prisma.service';
import { DEFAULT_JOB_OPTIONS, QUEUES, type QueueName } from '../queue/queue.constants';
import { OUTBOX_ROUTES, type OutboxEventType, type OutboxJobData } from './outbox.events';

const BATCH_SIZE = 50;
const MAX_ATTEMPTS = 10;
const POLL_MS = 1_000;

/**
 * Relays committed outbox events to BullMQ (worker process only).
 * Rows are claimed with FOR UPDATE SKIP LOCKED so several workers can run safely.
 * The BullMQ job id equals the event id, so a re-relay after a crash does not create a duplicate job.
 */
@Injectable()
export class OutboxRelayService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxRelayService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly queues: Map<QueueName, Queue>;

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.EMAIL) email: Queue,
    @InjectQueue(QUEUES.INVENTORY_ALERT) inventoryAlert: Queue,
    @InjectQueue(QUEUES.NOTIFICATION) notification: Queue,
  ) {
    this.queues = new Map<QueueName, Queue>([
      [QUEUES.EMAIL, email],
      [QUEUES.INVENTORY_ALERT, inventoryAlert],
      [QUEUES.NOTIFICATION, notification],
    ]);
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    this.logger.log('Outbox relay started');
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Relays one batch. Returns the number of events published. */
  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      return await this.prisma.transaction(async (tx) => {
        const rows = await tx.$queryRaw<
          {
            id: string;
            type: string;
            tenant_id: string | null;
            payload: Record<string, unknown>;
            attempts: number;
          }[]
        >`
          SELECT id, type, tenant_id, payload, attempts FROM outbox_events
          WHERE status = 'PENDING' AND available_at <= now()
          ORDER BY created_at
          LIMIT ${BATCH_SIZE}
          FOR UPDATE SKIP LOCKED`;

        let published = 0;
        for (const row of rows) {
          const queueName = OUTBOX_ROUTES[row.type as OutboxEventType] as QueueName | undefined;
          const queue = queueName ? this.queues.get(queueName) : undefined;
          if (!queue) {
            await tx.outboxEvent.update({
              where: { id: row.id },
              data: { status: 'FAILED', lastError: `No route for event type ${row.type}` },
            });
            continue;
          }
          try {
            const data: OutboxJobData = {
              eventId: row.id,
              type: row.type as OutboxEventType,
              tenantId: row.tenant_id,
              payload: row.payload,
            };
            await queue.add(row.type, data, { ...DEFAULT_JOB_OPTIONS, jobId: row.id });
            await tx.outboxEvent.update({
              where: { id: row.id },
              data: { status: 'PUBLISHED', publishedAt: new Date() },
            });
            published++;
          } catch (err) {
            const attempts = row.attempts + 1;
            await tx.outboxEvent.update({
              where: { id: row.id },
              data: {
                attempts,
                lastError: (err as Error).message.slice(0, 1000),
                status: attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
                availableAt: new Date(Date.now() + Math.min(2 ** attempts, 300) * 1000),
              },
            });
          }
        }
        return published;
      });
    } catch (err) {
      this.logger.error(`Outbox relay tick failed: ${(err as Error).message}`);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
