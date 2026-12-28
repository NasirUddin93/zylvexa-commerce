import { Queue } from 'bullmq';
import { DEFAULT_JOB_OPTIONS, QUEUES } from './infrastructure/queue/queue.constants';
import { QUEUE_PREFIX, redisConnection } from './infrastructure/queue/queue.module';

interface DeadLetter {
  queue: string;
  name: string;
  data: unknown;
  error: string;
  failedAt: string;
}

const USAGE = 'Usage: node dist/dead-letters.js list | retry <id|all> | discard <id>';

/** Jobs that were given up. Runs on the server; see docs/runbooks/queue-failure.md. */
export async function deadLetters([command, id]: string[], redisUrl: string): Promise<string[]> {
  const options = { connection: redisConnection(redisUrl), prefix: QUEUE_PREFIX };
  const dead = new Queue<DeadLetter>(QUEUES.DEAD_LETTER, options);
  try {
    const all = await dead.getJobs(['waiting']);
    if (command === 'list' && !id) {
      return all.map(
        (j) => `${j.id}  ${j.data.failedAt}  ${j.data.name}  ${j.data.error.replace(/\s+/g, ' ')}`,
      );
    }
    if (!id || !['retry', 'discard'].includes(command) || (command === 'discard' && id === 'all')) {
      throw new Error(USAGE);
    }
    const jobs = all.filter((job) => id === 'all' || job.id === id);
    if (!jobs.length) throw new Error('No such job');
    for (const job of jobs) {
      if (command === 'retry') {
        const queue = new Queue(job.data.queue, options);
        // A new id, because the failed job keeps its own for a week. Emails that were sent are not
        // sent again: notification_logs knows them by their event.
        await queue
          .add(job.data.name, job.data.data, { ...DEFAULT_JOB_OPTIONS, jobId: `again-${job.id}` })
          .finally(() => queue.close());
      }
      await job.remove();
    }
    return [`${jobs.length} job(s): ${command}`];
  } finally {
    await dead.close();
  }
}

if (require.main === module) {
  deadLetters(process.argv.slice(2), process.env.REDIS_URL ?? '').then(
    (lines) => process.stdout.write(`${lines.join('\n') || 'Nothing was given up'}\n`),
    (err: Error) => {
      console.error(err.message);
      process.exitCode = 1;
    },
  );
}
