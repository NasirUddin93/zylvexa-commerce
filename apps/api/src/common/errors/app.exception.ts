import { HttpException, HttpStatus } from '@nestjs/common';
import { type ErrorCode } from '@zylvexa/contracts';

/** Domain-aware HTTP exception carrying a stable, documented error code. */
export class AppException extends HttpException {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    status: HttpStatus,
    public readonly details: unknown[] = [],
  ) {
    super({ code, message, details }, status);
  }

  static notFound(entity: string) {
    return new AppException('NOT_FOUND', `${entity} not found`, HttpStatus.NOT_FOUND);
  }

  static forbidden(message = 'You do not have permission to perform this action') {
    return new AppException('FORBIDDEN', message, HttpStatus.FORBIDDEN);
  }

  static conflict(message: string, details: unknown[] = []) {
    return new AppException('CONFLICT', message, HttpStatus.CONFLICT, details);
  }

  static badRequest(message: string, details: unknown[] = []) {
    return new AppException('BAD_REQUEST', message, HttpStatus.BAD_REQUEST, details);
  }

  static invalidTransition(from: string, to: string) {
    return new AppException(
      'INVALID_STATE_TRANSITION',
      `Cannot move from ${from} to ${to}`,
      HttpStatus.CONFLICT,
      [{ from, to }],
    );
  }
}
