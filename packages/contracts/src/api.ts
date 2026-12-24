/** Standard success envelope returned by every Zylvexa API endpoint. */
export interface ApiSuccess<T, M = PaginationMeta | null> {
  success: true;
  message: string;
  data: T;
  meta: M;
}

/** Standard error envelope. `details` is only populated for client-correctable errors. */
export interface ApiError {
  success: false;
  message: string;
  error: {
    code: ErrorCode;
    details: unknown[];
    correlationId?: string;
  };
}

export type ApiResponse<T, M = PaginationMeta | null> = ApiSuccess<T, M> | ApiError;

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'BAD_REQUEST',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'ACCOUNT_LOCKED',
  'TOKEN_INVALID',
  'TOKEN_REUSED',
  'FORBIDDEN',
  'TENANT_REQUIRED',
  'TENANT_ACCESS_DENIED',
  'BRANCH_ACCESS_DENIED',
  'NOT_FOUND',
  'CONFLICT',
  'IDEMPOTENCY_KEY_REQUIRED',
  'IDEMPOTENCY_KEY_REUSED',
  'IDEMPOTENCY_IN_PROGRESS',
  'INSUFFICIENT_STOCK',
  'INVALID_STATE_TRANSITION',
  'STORE_NOT_ACCEPTING_ORDERS',
  'PAYMENT_UNAVAILABLE',
  'SUBSCRIPTION_INACTIVE',
  'PLAN_LIMIT_REACHED',
  'RATE_LIMITED',
  'PAYLOAD_TOO_LARGE',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Header used by authenticated clients to select the active tenant. */
export const TENANT_HEADER = 'x-tenant-id';
/** Header required on sensitive write operations. */
export const IDEMPOTENCY_HEADER = 'idempotency-key';
/** Header carrying the storefront host, forwarded by the storefront server. */
export const STOREFRONT_HOST_HEADER = 'x-storefront-host';
