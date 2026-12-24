import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { type OnApplicationBootstrap } from '@nestjs/common';
import { type Queue } from 'bullmq';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { ShipmentsService } from './shipments.service';

/** Has its own queue, so a slow courier never delays payments or other housekeeping. */
@Processor(QUEUES.SHIPPING)
export class ShipmentsProcessor extends WorkerHost implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(QUEUES.SHIPPING) private readonly queue: Queue,
    private readonly shipments: ShipmentsService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'check-shipments',
      { every: 5 * 60_000 },
      { name: 'check-shipments' },
    );
  }

  process(): Promise<unknown> {
    return this.shipments.checkOpen();
  }
}
