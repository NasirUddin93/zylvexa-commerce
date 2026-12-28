import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { type Queue } from 'bullmq';
import { once } from 'node:events';
import { type AddressInfo } from 'node:net';
import { deadLetters } from '../src/dead-letters';
import { PrismaService } from '../src/database/prisma.service';
import { MetricsService } from '../src/infrastructure/metrics/metrics.service';
import { serveWorkerMetrics } from '../src/infrastructure/metrics/worker-metrics.server';
import { WorkerMetricsService } from '../src/infrastructure/metrics/worker-metrics.service';
import { QUEUES } from '../src/infrastructure/queue/queue.constants';
import { PaymentsProcessor } from '../src/modules/payments/payments.processor';
import { ShipmentsProcessor } from '../src/modules/shipments/shipments.processor';
import { SubscriptionsProcessor } from '../src/modules/subscriptions/subscriptions.processor';
import { WorkerModule } from '../src/worker.module';

/** The worker has its own list of modules, so a module that works in the API can break it. */
describe('Worker (e2e)', () => {
  it('starts with everything its jobs need', async () => {
    const worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker.useLogger(false);
    await worker.init();
    await expect(worker.get(PaymentsProcessor).process()).resolves.toEqual({
      // Other tests may have left something to do.
      cancelled: expect.any(Number),
      payments: expect.any(Number),
      refunds: expect.any(Number),
    });
    await expect(worker.get(SubscriptionsProcessor).process()).resolves.toEqual(
      expect.objectContaining({ renewals: expect.any(Number), ended: expect.any(Number) }),
    );
    await expect(worker.get(ShipmentsProcessor).process()).resolves.toEqual(expect.any(Number));
    await worker.close();
  });

  it('reports failed jobs, stuck work and the last backup to Prometheus', async () => {
    const worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker.useLogger(false);
    await worker.init();
    const prisma = worker.get(PrismaService);
    const metrics = worker.get(WorkerMetricsService);
    const server = serveWorkerMetrics(worker, 0);
    await once(server, 'listening');
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const scrape = async () => (await fetch(`${url}/metrics`)).text();
    const queue = (name: string) => worker.get<Queue>(getQueueToken(name), { strict: false });
    const finishedAt = new Date('2026-01-02T03:04:05Z');
    const event = await prisma.outboxEvent.create({
      // Not available yet, so the relay leaves it alone.
      data: {
        type: 'order.placed',
        payload: {},
        createdAt: new Date(Date.now() - 3_600_000),
        availableAt: new Date(Date.now() + 3_600_000),
      },
    });
    await prisma.backupRun.deleteMany();
    await prisma.backupRun.create({ data: { finishedAt, fileName: 'test.dump', sizeBytes: 1 } });
    try {
      await queue(QUEUES.DEAD_LETTER).obliterate({ force: true });
      await queue(QUEUES.EMAIL).add(
        'user.registered',
        { eventId: event.id, type: 'user.registered', tenantId: null, payload: { userId: 'x' } },
        { attempts: 1 },
      );
      const failed =
        'queue_jobs_total{queue="email-queue",name="user.registered",result="failed"} 1';
      const given = () => queue(QUEUES.DEAD_LETTER).count();
      const until = async (ready: () => Promise<boolean>) => {
        for (let i = 0; i < 50 && !(await ready()); i++) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      };
      await until(async () => (await scrape()).includes(failed) && (await given()) === 1);
      // Not read(), which would hide an error.
      await metrics.readRedis();
      await metrics.readDatabase();
      await metrics.readBusiness();
      const text = await scrape();
      expect(text).toContain(failed);
      expect(text).toContain('queue_jobs{queue="dead-letter-queue",state="waiting"} 1');
      expect(text).toMatch(/^business_items_stuck\{what="outbox"\} [1-9]/m);
      expect(text).toContain(
        `database_last_backup_timestamp_seconds ${finishedAt.getTime() / 1000}`,
      );
      expect(text).toMatch(/^database_stat\{what="connections"\} [1-9]/m);
      expect(text).toMatch(/^redis_memory_bytes\{kind="used"\} [1-9]/m);
      expect(text).not.toMatch(/NaN/);
      expect((await fetch(`${url}/`)).status).toBe(404);

      // On the server: node dist/dead-letters.js
      const redis = process.env.REDIS_URL!;
      const [listed] = await deadLetters(['list'], redis);
      const id = listed.split(' ')[0];
      expect(listed).toContain('user.registered');
      await expect(deadLetters(['retry', 'other'], redis)).rejects.toThrow('No such job');
      await expect(deadLetters(['discard', 'all'], redis)).rejects.toThrow('Usage');
      await deadLetters(['retry', id], redis);
      expect(await queue(QUEUES.EMAIL).getJob(`again-${id}`)).toMatchObject({
        data: { eventId: event.id },
      });
    } finally {
      await queue(QUEUES.EMAIL).obliterate({ force: true });
      await queue(QUEUES.DEAD_LETTER).obliterate({ force: true });
      await prisma.outboxEvent.delete({ where: { id: event.id } });
      await prisma.backupRun.deleteMany();
      server.close();
      server.closeAllConnections();
      await worker.close();
    }
  });

  it('keeps the old numbers and their age when a source does not answer', async () => {
    const worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker.useLogger(false);
    const metrics = worker.get(WorkerMetricsService);
    await expect(
      metrics.read('database', () => Promise.reject(new Error('down'))),
    ).resolves.toBeUndefined();
    const text = await worker.get(MetricsService).registry.metrics();
    expect(text).not.toContain('source="database"');
    await worker.close();
  });
});
