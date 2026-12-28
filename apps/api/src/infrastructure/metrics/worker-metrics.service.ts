import { getQueueToken, WorkerHost } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { DiscoveryService, ModuleRef } from '@nestjs/core';
import { type Prisma } from '@prisma/client';
import { type Job, type Queue } from 'bullmq';
import type Redis from 'ioredis';
import { Counter, Gauge, Histogram } from 'prom-client';
import { PrismaService } from '../../database/prisma.service';
import { QUEUES } from '../queue/queue.constants';
import { InjectRedis } from '../redis/redis.module';
import { MetricsService } from './metrics.service';

const SECOND_MS = 1_000;
const JOB_STATES = ['waiting', 'active', 'delayed', 'failed'] as const;

type Numbers = Record<string, bigint | number | Prisma.Decimal | null>;

/**
 * Metrics that only the worker has: its jobs, and what waits in Redis and PostgreSQL. The numbers
 * cover all businesses and hold no names. They are read on a timer, not when Prometheus asks, so a
 * database that hangs cannot make the worker look dead. Until it answers the old numbers stay, and
 * `monitor_last_success_timestamp_seconds` shows their age. Every worker reports the same numbers,
 * so queries must use `max`, not `sum`.
 */
@Injectable()
export class WorkerMetricsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(WorkerMetricsService.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly running = new Set<string>();

  private readonly jobs: Counter<'queue' | 'name' | 'result'>;
  private readonly jobDuration: Histogram<'queue' | 'name'>;
  private readonly jobWait: Histogram<'queue'>;
  private readonly jobSuccess: Gauge<'queue' | 'name'>;
  private readonly queueJobs: Gauge<'queue' | 'state'>;
  private readonly lastSuccess: Gauge<'source'>;
  private readonly redisMemory: Gauge<'kind'>;
  private readonly outbox: Gauge<'status'>;
  private readonly waiting: Gauge<'what'>;
  private readonly database: Gauge<'what'>;
  private readonly lastBackup: Gauge;
  private readonly recentPayments: Gauge<'status'>;

  constructor(
    metrics: MetricsService,
    private readonly prisma: PrismaService,
    private readonly discovery: DiscoveryService,
    private readonly moduleRef: ModuleRef,
    @InjectRedis() private readonly redis: Redis,
  ) {
    const registers = [metrics.registry];
    this.jobs = new Counter({
      name: 'queue_jobs_total',
      help: 'Finished job attempts. result: completed, retry, or failed when no attempt is left',
      labelNames: ['queue', 'name', 'result'],
      registers,
    });
    this.jobDuration = new Histogram({
      name: 'queue_job_duration_seconds',
      help: 'How long a job attempt ran',
      labelNames: ['queue', 'name'],
      buckets: [0.05, 0.25, 1, 5, 15, 60, 300],
      registers,
    });
    this.jobWait = new Histogram({
      name: 'queue_job_wait_seconds',
      help: 'How long a due job waited for its first attempt',
      labelNames: ['queue'],
      buckets: [0.1, 1, 5, 15, 60, 300, 1800],
      registers,
    });
    this.jobSuccess = new Gauge({
      name: 'queue_job_last_success_timestamp_seconds',
      help: 'When this worker last completed the job',
      labelNames: ['queue', 'name'],
      registers,
    });
    this.queueJobs = new Gauge({
      name: 'queue_jobs',
      help: 'Jobs in a queue now',
      labelNames: ['queue', 'state'],
      registers,
    });
    this.lastSuccess = new Gauge({
      name: 'monitor_last_success_timestamp_seconds',
      help: 'When the worker last read its numbers from this source',
      labelNames: ['source'],
      registers,
    });
    this.redisMemory = new Gauge({
      name: 'redis_memory_bytes',
      help: 'Memory of Redis. kind: used, or max (0 without a limit)',
      labelNames: ['kind'],
      registers,
    });
    this.outbox = new Gauge({
      name: 'outbox_events',
      help: 'Outbox events that are not in a queue yet',
      labelNames: ['status'],
      registers,
    });
    this.waiting = new Gauge({
      name: 'business_items_stuck',
      help: 'Items that should have moved on. See docs/deployment/monitoring.md',
      labelNames: ['what'],
      registers,
    });
    this.database = new Gauge({
      name: 'database_stat',
      help: 'connections, max_connections, blocked_queries, longest_transaction_seconds, size_bytes',
      labelNames: ['what'],
      registers,
    });
    this.lastBackup = new Gauge({
      name: 'database_last_backup_timestamp_seconds',
      help: 'When backup-db.sh last succeeded, or 0',
      registers,
    });
    this.recentPayments = new Gauge({
      name: 'online_payment_attempts_recent',
      help: 'Online payment attempts that were started in the last 3 hours, by status',
      labelNames: ['status'],
      registers,
    });
  }

  onApplicationBootstrap(): void {
    this.watchJobs();
    this.every(15 * SECOND_MS, 'redis', () => this.readRedis());
    this.every(30 * SECOND_MS, 'database', () => this.readDatabase());
    this.every(5 * 60 * SECOND_MS, 'business', () => this.readBusiness());
  }

  onApplicationShutdown(): void {
    this.timers.forEach(clearInterval);
  }

  /** Reads one source, unless it is still being read. Never throws. */
  async read(source: string, fn: () => Promise<void>): Promise<void> {
    if (this.running.has(source)) return;
    this.running.add(source);
    try {
      await fn();
      this.lastSuccess.set({ source }, Date.now() / 1000);
    } catch (err) {
      this.logger.error(`Could not read ${source} for monitoring: ${(err as Error).message}`);
    } finally {
      this.running.delete(source);
    }
  }

  async readRedis(): Promise<void> {
    // Fails fast when Redis is down, unlike the queues, which wait for it.
    const info = await this.redis.info('memory');
    const bytes = (name: string) => Number(new RegExp(`^${name}:(\\d+)`, 'm').exec(info)?.[1] ?? 0);
    this.redisMemory.set({ kind: 'used' }, bytes('used_memory'));
    this.redisMemory.set({ kind: 'max' }, bytes('maxmemory'));
    for (const queue of Object.values(QUEUES)) {
      const counts = await this.moduleRef
        .get<Queue>(getQueueToken(queue), { strict: false })
        .getJobCounts(...JOB_STATES);
      for (const state of JOB_STATES) this.queueJobs.set({ queue, state }, counts[state] ?? 0);
    }
  }

  /** Cheap questions: all of them use an index or the server's own statistics. */
  async readDatabase(): Promise<void> {
    const [row] = await this.prisma.$queryRaw<Numbers[]>`
      SELECT
        (SELECT count(*) FROM outbox_events WHERE status = 'PENDING') AS outbox_pending,
        (SELECT count(*) FROM outbox_events WHERE status = 'FAILED') AS outbox_failed,
        (SELECT count(*) FROM outbox_events
          WHERE status = 'PENDING' AND created_at < now() - interval '5 minutes') AS outbox,
        (SELECT count(*) FROM stock_reservations
          WHERE status = 'ACTIVE' AND expires_at < now() - interval '10 minutes') AS reservations,
        (SELECT count(*) FROM orders o
          WHERE payment_method = 'ONLINE' AND payment_status = 'UNPAID' AND status = 'PENDING'
            AND payment_due_at < now() - interval '45 minutes'
            -- These wait for a person, not for the worker.
            AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.tenant_id = o.tenant_id
              AND p.order_id = o.id AND p.status = 'REVIEW')) AS unpaid_orders,
        (SELECT count(*) FROM pg_stat_activity
          WHERE datname = current_database() AND backend_type = 'client backend') AS connections,
        (SELECT setting::int FROM pg_settings WHERE name = 'max_connections') AS max_connections,
        (SELECT count(*) FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock') AS blocked_queries,
        (SELECT coalesce(max(extract(epoch FROM now() - xact_start)), 0) FROM pg_stat_activity
          WHERE datname = current_database() AND backend_type = 'client backend')
          AS longest_transaction_seconds`;
    this.outbox.set({ status: 'pending' }, Number(row.outbox_pending));
    this.outbox.set({ status: 'failed' }, Number(row.outbox_failed));
    this.setAll(this.waiting, row, ['outbox', 'reservations', 'unpaid_orders']);
    this.setAll(this.database, row, [
      'connections',
      'max_connections',
      'blocked_queries',
      'longest_transaction_seconds',
    ]);
  }

  /** Questions that may read whole tables, so they are asked less often. */
  async readBusiness(): Promise<void> {
    const [row] = await this.prisma.$queryRaw<Numbers[]>`
      SELECT
        (SELECT count(*) FROM payments
          WHERE status = 'PENDING' AND created_at < now() - interval '2 hours') AS payments,
        (SELECT count(*) FROM payments WHERE status = 'REVIEW') AS payments_to_review,
        (SELECT count(*) FROM refunds WHERE status = 'PENDING' AND reference IS NULL
          AND created_at < now() - interval '1 hour') AS refunds_unknown,
        (SELECT count(*) FROM subscription_payments WHERE status = 'REVIEW'
          OR (status = 'PENDING' AND created_at < now() - interval '1 day'))
          AS subscription_payments,
        (SELECT count(*) FROM shipments
          WHERE status = 'BOOKING' AND created_at < now() - interval '1 hour') AS shipments,
        (SELECT count(*) FROM shipments
          WHERE status = 'REFUSED' AND created_at > now() - interval '1 day') AS shipments_refused,
        (SELECT count(*) FROM orders WHERE status IN ('CONFIRMED', 'PROCESSING', 'READY_TO_SHIP')
          AND updated_at < now() - interval '3 days') AS orders_processing,
        (SELECT coalesce(extract(epoch FROM max(finished_at)), 0) FROM backup_runs) AS last_backup,
        pg_database_size(current_database()) AS size_bytes`;
    this.setAll(this.waiting, row, [
      'payments',
      'payments_to_review',
      'refunds_unknown',
      'subscription_payments',
      'shipments',
      'shipments_refused',
      'orders_processing',
    ]);
    this.setAll(this.database, row, ['size_bytes']);
    this.lastBackup.set(Number(row.last_backup));

    const recent = await this.prisma.payment.groupBy({
      by: ['status'],
      where: { createdAt: { gt: new Date(Date.now() - 3 * 3600 * SECOND_MS) } },
      _count: { _all: true },
    });
    this.recentPayments.reset();
    for (const r of recent) {
      this.recentPayments.set({ status: r.status.toLowerCase() }, r._count._all);
    }
  }

  private setAll(gauge: Gauge<'what'>, row: Numbers, names: string[]): void {
    for (const what of names) gauge.set({ what }, Number(row[what]));
  }

  private every(ms: number, source: string, fn: () => Promise<void>): void {
    void this.read(source, fn);
    this.timers.push(setInterval(() => void this.read(source, fn), ms));
  }

  /** Counts the jobs of every processor, so a new one is watched without doing anything. */
  private watchJobs(): void {
    for (const { instance } of this.discovery.getProviders()) {
      if (!(instance instanceof WorkerHost)) continue;
      const { worker } = instance;
      const queue = worker.name;
      worker.on('active', (job: Job) => {
        const due = job.timestamp + (job.opts.delay ?? 0);
        if (job.attemptsMade === 0 && job.processedOn) {
          this.jobWait.observe({ queue }, Math.max(0, job.processedOn - due) / 1000);
        }
      });
      worker.on('completed', (job: Job) => {
        this.finished(queue, job, 'completed');
        this.jobSuccess.set({ queue, name: job.name }, Date.now() / 1000);
      });
      worker.on('failed', (job: Job | undefined) => {
        // Unknown when the job itself is gone from Redis.
        if (!job) return;
        const last = job.attemptsMade >= (job.opts.attempts ?? 1);
        this.finished(queue, job, last ? 'failed' : 'retry');
      });
    }
  }

  private finished(queue: string, job: Job, result: string): void {
    this.jobs.inc({ queue, name: job.name, result });
    if (job.processedOn && job.finishedOn) {
      this.jobDuration.observe(
        { queue, name: job.name },
        Math.max(0, job.finishedOn - job.processedOn) / 1000,
      );
    }
  }
}
