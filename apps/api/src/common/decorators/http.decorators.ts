import { applyDecorators, SetMetadata, UseInterceptors } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import { IDEMPOTENCY_HEADER } from '@zylvexa/contracts';
import { IdempotencyInterceptor } from '../interceptors/idempotency.interceptor';

export const RESPONSE_MESSAGE_KEY = 'zylvexa:responseMessage';
export const RAW_RESPONSE_KEY = 'zylvexa:rawResponse';

/** Human-readable message placed in the success envelope. */
export const ResponseMessage = (message: string) => SetMetadata(RESPONSE_MESSAGE_KEY, message);

/** Skip the JSON envelope (e.g. Prometheus metrics). */
export const RawResponse = () => SetMetadata(RAW_RESPONSE_KEY, true);

/** Requires an `Idempotency-Key` header; replays the stored response on retry. */
export function Idempotent() {
  return applyDecorators(
    UseInterceptors(IdempotencyInterceptor),
    ApiHeader({
      name: IDEMPOTENCY_HEADER,
      required: true,
      description: 'Unique key per logical operation (e.g. a UUID). Retries must reuse it.',
    }),
  );
}
