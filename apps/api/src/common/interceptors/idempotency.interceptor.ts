import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IDEMPOTENCY_HEADER } from '@zylvexa/contracts';
import { type Request, type Response } from 'express';
import { catchError, from, mergeMap, type Observable, of, throwError } from 'rxjs';
import { PrismaService } from '../../database/prisma.service';
import { type CustomerContext } from '../context/customer-context';
import { type AuthUser, type TenantContext } from '../context/tenant-context';
import { AppException } from '../errors/app.exception';
import { Paginated } from '../http/paginated';
import { sha256 } from '../utils/crypto';
import { headerValue } from '../utils/http';

const KEY_RE = /^[A-Za-z0-9_-]{8,120}$/;
const TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Makes sensitive writes safe to retry. The first request with a given key runs the handler
 * and stores its result; retries with the same key and payload replay the stored result,
 * a different payload is rejected, and a concurrent duplicate gets 409.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context
      .switchToHttp()
      .getRequest<
        Request & { user?: AuthUser; tenantContext?: TenantContext; customer?: CustomerContext }
      >();
    const res = context.switchToHttp().getResponse<Response>();

    const key = headerValue(req, IDEMPOTENCY_HEADER);
    if (!key || !KEY_RE.test(key)) {
      throw new AppException(
        'IDEMPOTENCY_KEY_REQUIRED',
        `A valid ${IDEMPOTENCY_HEADER} header (8-120 chars: letters, digits, - or _) is required`,
        HttpStatus.BAD_REQUEST,
      );
    }
    // Customers get their own scope: a key must never replay another customer's order.
    const scopeOwnerId =
      req.customer?.customerId ?? req.tenantContext?.tenantId ?? req.user?.userId;
    if (!scopeOwnerId) throw new AppException('UNAUTHENTICATED', 'Authentication required', 401);

    const scope = `${req.method} ${String(req.route?.path ?? req.path)}`;
    const requestHash = sha256(`${scope}\n${req.originalUrl}\n${JSON.stringify(req.body ?? {})}`);

    return from(this.begin(scopeOwnerId, scope, key, requestHash)).pipe(
      mergeMap((existing) => {
        if (existing) {
          res.status(existing.status);
          res.setHeader('Idempotent-Replayed', 'true');
          return of(existing.body);
        }
        return next.handle().pipe(
          mergeMap((result) =>
            from(this.complete(scopeOwnerId, scope, key, res.statusCode, result)).pipe(
              mergeMap(() => of(result)),
            ),
          ),
          catchError((err) =>
            from(this.abandon(scopeOwnerId, scope, key)).pipe(
              mergeMap(() => throwError(() => err)),
            ),
          ),
        );
      }),
    );
  }

  private async begin(scopeOwnerId: string, scope: string, key: string, requestHash: string) {
    try {
      await this.prisma.idempotencyKey.create({
        data: { scopeOwnerId, scope, key, requestHash, expiresAt: new Date(Date.now() + TTL_MS) },
      });
      return null;
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') throw err;
    }

    const existing = await this.prisma.idempotencyKey.findUnique({
      where: { scopeOwnerId_scope_key: { scopeOwnerId, scope, key } },
    });
    if (!existing) {
      throw new AppException(
        'IDEMPOTENCY_IN_PROGRESS',
        'Please retry the request',
        HttpStatus.CONFLICT,
      );
    }
    if (existing.requestHash !== requestHash) {
      throw new AppException(
        'IDEMPOTENCY_KEY_REUSED',
        'This idempotency key was already used with a different request',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (existing.status === 'IN_PROGRESS') {
      throw new AppException(
        'IDEMPOTENCY_IN_PROGRESS',
        'A request with this idempotency key is still being processed',
        HttpStatus.CONFLICT,
      );
    }
    const stored = existing.responseBody as {
      paginated?: boolean;
      items?: unknown[];
      meta?: { page: number; pageSize: number; total: number };
      value?: unknown;
    } | null;
    const body =
      stored?.paginated && stored.meta
        ? new Paginated(
            stored.items ?? [],
            stored.meta.page,
            stored.meta.pageSize,
            stored.meta.total,
          )
        : (stored?.value ?? null);
    return { status: existing.responseStatus ?? 200, body };
  }

  private async complete(
    scopeOwnerId: string,
    scope: string,
    key: string,
    status: number,
    result: unknown,
  ) {
    const responseBody =
      result instanceof Paginated
        ? { paginated: true, items: result.items, meta: result.meta }
        : { value: result ?? null };
    await this.prisma.idempotencyKey.update({
      where: { scopeOwnerId_scope_key: { scopeOwnerId, scope, key } },
      data: {
        status: 'COMPLETED',
        responseStatus: status,
        responseBody: JSON.parse(JSON.stringify(responseBody)) as Prisma.InputJsonValue,
      },
    });
  }

  /** Failed requests release the key so the client can retry after fixing the problem. */
  private async abandon(scopeOwnerId: string, scope: string, key: string) {
    await this.prisma.idempotencyKey
      .delete({ where: { scopeOwnerId_scope_key: { scopeOwnerId, scope, key } } })
      .catch(() => undefined);
  }
}
