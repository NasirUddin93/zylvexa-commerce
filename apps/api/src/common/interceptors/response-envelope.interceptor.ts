import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type ApiSuccess } from '@zylvexa/contracts';
import { map, type Observable } from 'rxjs';
import { RAW_RESPONSE_KEY, RESPONSE_MESSAGE_KEY } from '../decorators/http.decorators';
import { Paginated } from '../http/paginated';

/** Wraps handler results into `{ success, message, data, meta }`. */
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE_KEY, targets)) return next.handle();
    const message = this.reflector.getAllAndOverride<string>(RESPONSE_MESSAGE_KEY, targets) ?? 'OK';

    return next.handle().pipe(
      map((result): ApiSuccess<unknown, unknown> | StreamableFile => {
        // A download, e.g. a report as CSV.
        if (result instanceof StreamableFile) return result;
        if (result instanceof Paginated) {
          return { success: true, message, data: result.items, meta: result.meta };
        }
        return { success: true, message, data: result ?? null, meta: null };
      }),
    );
  }
}
