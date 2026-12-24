import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { type OnApplicationBootstrap } from '@nestjs/common';
import { type Queue } from 'bullmq';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { SubscriptionLifecycleService } from './subscription-lifecycle.service';

@Processor(QUEUES.SUBSCRIPTIONS)
export class SubscriptionsProcessor extends WorkerHost implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(QUEUES.SUBSCRIPTIONS) private readonly queue: Queue,
    private readonly lifecycle: SubscriptionLifecycleService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'subscription-lifecycle',
      { every: 60_000 },
      { name: 'subscription-lifecycle' },
    );
  }

  process(): Promise<unknown> {
    return this.lifecycle.run();
  }
}
