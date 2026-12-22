import { Injectable, type NestMiddleware } from '@nestjs/common';
import { type NextFunction, type Request, type Response } from 'express';
import { resolveCorrelationId } from './correlation-id';
import { RequestContext } from './request-context';

/** Establishes the per-request async context (correlation id, client ip, user agent). */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const correlationId = resolveCorrelationId(req);
    res.setHeader('x-request-id', correlationId);
    RequestContext.run(
      { correlationId, ip: req.ip, userAgent: req.headers['user-agent']?.slice(0, 512) },
      next,
    );
  }
}
