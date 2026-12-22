import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { type Job, type Queue } from 'bullmq';
import { PrismaService } from '../../database/prisma.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { ReservationsService } from '../inventory/reservations.service';

/** Scheduled housekeeping jobs (BullMQ job schedulers; one schedule cluster-wide). */
@Processor(QUEUES.MAINTENANCE)
export class MaintenanceProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(MaintenanceProcessor.name);

  constructor(
    @InjectQueue(QUEUES.MAINTENANCE) private readonly queue: Queue,
    private readonly reservations: ReservationsService,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'expire-reservations',
      { every: 60_000 },
      { name: 'expire-reservations' },
    );
    await this.queue.upsertJobScheduler(
      'purge-idempotency-keys',
      { every: 3_600_000 },
      { name: 'purge-idempotency-keys' },
    );
    this.logger.log('Maintenance schedules registered');
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case 'expire-reservations':
        return { expired: await this.reservations.expireDue() };
      case 'purge-idempotency-keys': {
        const { count } = await this.prisma.idempotencyKey.deleteMany({
          where: { expiresAt: { lt: new Date() } },
        });
        return { purged: count };
      }
      default:
        return null;
    }
  }
}
