import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { type Job, type Queue } from 'bullmq';
import { QUEUES } from './queue.constants';

/**
 * Permanently failed jobs (retries exhausted) are copied to the dead-letter queue for
 * inspection and manual replay. Nothing is silently dropped.
 */
@Injectable()
export class DeadLetterService {
  private readonly logger = new Logger(DeadLetterService.name);

  constructor(@InjectQueue(QUEUES.DEAD_LETTER) private readonly dlq: Queue) {}

  isFinalAttempt(job: Job): boolean {
    return job.attemptsMade >= (job.opts.attempts ?? 1);
  }

  async capture(queue: string, job: Job, error: Error): Promise<void> {
    this.logger.error(`Job ${queue}/${job.name} (${job.id}) failed permanently: ${error.message}`);
    await this.dlq.add(
      `${queue}:${job.name}`,
      {
        queue,
        jobId: job.id,
        name: job.name,
        data: job.data,
        error: error.message,
        failedAt: new Date().toISOString(),
      },
      // BullMQ refuses a colon in an id.
      { removeOnComplete: false, removeOnFail: false, jobId: `${queue}-${job.id}` },
    );
  }
}
