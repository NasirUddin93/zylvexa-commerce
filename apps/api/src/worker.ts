import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppConfigService } from './config/app-config.service';
import { serveWorkerMetrics } from './infrastructure/metrics/worker-metrics.server';
import { WorkerModule } from './worker.module';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  serveWorkerMetrics(app, app.get(AppConfigService).get('WORKER_METRICS_PORT'));
  app.get(Logger).log('Zylvexa worker started');
}

void bootstrap();
