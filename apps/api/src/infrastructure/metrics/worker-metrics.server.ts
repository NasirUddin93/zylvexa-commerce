import { type INestApplicationContext, Logger } from '@nestjs/common';
import { createServer, type Server } from 'node:http';
import { MetricsService } from './metrics.service';

/**
 * Serves `/metrics` for Prometheus and the health check of the container. Never publish the port:
 * the numbers cover every business. A failure is only logged, because jobs matter more.
 */
export function serveWorkerMetrics(app: INestApplicationContext, port: number): Server {
  const logger = new Logger('WorkerMetrics');
  const { registry } = app.get(MetricsService);
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    registry.metrics().then(
      (body) => res.writeHead(200, { 'content-type': registry.contentType }).end(body),
      (err: Error) => {
        logger.error(`Metrics failed: ${err.message}`);
        res.writeHead(500).end();
      },
    );
  });
  server.on('error', (err) => logger.error(`No metrics on port ${port}: ${err.message}`));
  return server.listen(port, '0.0.0.0');
}
