import { type Params } from 'nestjs-pino';
import { AppConfigService } from '../config/app-config.service';
import { resolveCorrelationId } from '../common/context/correlation-id';
import { RequestContext } from '../common/context/request-context';

/** Structured JSON logs with correlation, tenant and actor ids. Secrets are redacted. */
export function loggerOptions(config: AppConfigService): Params {
  // pino-pretty is a dev dependency: fall back to JSON logs when it is not installed (e.g. in images).
  const pretty = !config.isProduction && !config.isTest && isInstalled('pino-pretty');
  return {
    pinoHttp: {
      level: config.get('LOG_LEVEL'),
      genReqId: (req) => resolveCorrelationId(req),
      customProps: () => {
        const ctx = RequestContext.get();
        return { tenantId: ctx?.tenantId, userId: ctx?.userId };
      },
      autoLogging: {
        ignore: (req) => (req.url ?? '').startsWith('/api/health') || req.url === '/api/metrics',
      },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          '*.password',
          '*.newPassword',
          '*.currentPassword',
          '*.token',
          '*.refreshToken',
          '*.accessToken',
        ],
        censor: '[REDACTED]',
      },
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
      },
      transport: pretty
        ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' } }
        : undefined,
    },
  };
}

function isInstalled(name: string): boolean {
  try {
    require.resolve(name);
    return true;
  } catch {
    return false;
  }
}
