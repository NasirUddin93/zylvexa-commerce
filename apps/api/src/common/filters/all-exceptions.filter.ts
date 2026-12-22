import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type ApiError, type ErrorCode } from '@zylvexa/contracts';
import { type Response } from 'express';
import { RequestContext } from '../context/request-context';
import { AppException } from '../errors/app.exception';

const STATUS_CODES: Record<number, ErrorCode> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'RATE_LIMITED',
};

interface Normalized {
  status: number;
  code: ErrorCode;
  message: string;
  details: unknown[];
}

/**
 * Converts every error into the standard error envelope. Database errors and stack traces
 * never reach the client; unexpected errors are logged with the correlation id.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const n = this.normalize(exception);

    if (n.status >= 500) {
      this.logger.error(
        { err: exception, correlationId: RequestContext.get()?.correlationId },
        'Unhandled exception',
      );
    }

    const body: ApiError = {
      success: false,
      message: n.message,
      error: {
        code: n.code,
        details: n.details,
        correlationId: RequestContext.get()?.correlationId,
      },
    };
    if (!res.headersSent) res.status(n.status).json(body);
  }

  private normalize(exception: unknown): Normalized {
    if (exception instanceof AppException) {
      return {
        status: exception.getStatus(),
        code: exception.code,
        message: exception.message,
        details: exception.details,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const message =
        typeof response === 'object' && response && 'message' in response
          ? String(Array.isArray(response.message) ? response.message[0] : response.message)
          : exception.message;
      return {
        status,
        code: STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST'),
        message: status >= 500 ? 'Internal server error' : message,
        details: [],
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002': {
          const target = exception.meta?.target;
          return {
            status: HttpStatus.CONFLICT,
            code: 'CONFLICT',
            message: 'A record with the same unique value already exists',
            details: Array.isArray(target)
              ? [{ fields: target.filter((f) => f !== 'tenant_id' && f !== 'tenantId') }]
              : [],
          };
        }
        case 'P2025':
          return {
            status: HttpStatus.NOT_FOUND,
            code: 'NOT_FOUND',
            message: 'Record not found',
            details: [],
          };
        case 'P2003':
          return {
            status: HttpStatus.CONFLICT,
            code: 'CONFLICT',
            message: 'The record is referenced by other records or references a missing record',
            details: [],
          };
      }
    }

    if (exception instanceof Error && /violates check constraint/i.test(exception.message)) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        message: 'The operation violates a data integrity rule',
        details: [],
      };
    }

    if (
      exception instanceof Error &&
      'type' in exception &&
      exception.type === 'entity.too.large'
    ) {
      return {
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body is too large',
        details: [],
      };
    }

    return { status: 500, code: 'INTERNAL_ERROR', message: 'Internal server error', details: [] };
  }
}
