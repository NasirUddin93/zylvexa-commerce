import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { type OnApplicationBootstrap } from '@nestjs/common';
import { type Queue } from 'bullmq';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { PaymentReconcilerService } from './payment-reconciler.service';

/** Has its own queue, so a slow payment provider never delays other housekeeping. */
@Processor(QUEUES.PAYMENTS)
export class PaymentsProcessor extends WorkerHost implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(QUEUES.PAYMENTS) private readonly queue: Queue,
    private readonly reconciler: PaymentReconcilerService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'reconcile-payments',
      { every: 60_000 },
      { name: 'reconcile-payments' },
    );
  }

  process(): Promise<unknown> {
    return this.reconciler.run();
  }
}
