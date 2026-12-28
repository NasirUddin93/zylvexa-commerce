import { Injectable } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

/** Prometheus metrics (request rate, latency, error rate, process stats). */
@Injectable()
export class MetricsService {
  readonly registry = new Registry();

  readonly httpDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request latency',
    labelNames: ['method', 'route', 'status'] as const,
    buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [this.registry],
  });

  readonly authFailures = new Counter({
    name: 'auth_failed_logins_total',
    help: 'Failed login attempts',
    registers: [this.registry],
  });

  private readonly providerDuration = new Histogram({
    name: 'provider_request_duration_seconds',
    help: 'Requests to payment providers and couriers. outcome: ok or unavailable',
    labelNames: ['provider', 'outcome'] as const,
    buckets: [0.25, 0.5, 1, 2.5, 5, 10, 20],
    registers: [this.registry],
  });

  /** Measures a request to an outside service. It is unavailable when it throws or answers 5xx. */
  async providerRequest<T extends { status: number }>(
    provider: string,
    send: () => Promise<T>,
  ): Promise<T> {
    const end = this.providerDuration.startTimer({ provider });
    try {
      const res = await send();
      end({ outcome: res.status < 500 ? 'ok' : 'unavailable' });
      return res;
    } catch (err) {
      end({ outcome: 'unavailable' });
      throw err;
    }
  }

  constructor() {
    collectDefaultMetrics({ register: this.registry });
  }
}
