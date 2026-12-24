'use client';

import {
  type ApiError,
  type ApiSuccess,
  type ErrorCode,
  IDEMPOTENCY_HEADER,
  type PaginationMeta,
  TENANT_HEADER,
} from '@zylvexa/contracts';
import { useAuthStore } from './auth-store';

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode | 'NETWORK_ERROR',
    message: string,
    public readonly details: unknown[] = [],
  ) {
    super(message);
  }
}

let refreshing: Promise<string | null> | null = null;

/** Exchanges the httpOnly refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= fetch('/api/v1/auth/refresh', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const body = (await res.json()) as ApiSuccess<{ accessToken: string }>;
      useAuthStore.getState().setAccessToken(body.data.accessToken);
      return body.data.accessToken;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** Sends an Idempotency-Key (generated per logical operation). */
  idempotencyKey?: string;
  tenantScoped?: boolean;
}

/** Sends the request, once more with a new access token if the old one has expired. */
async function request(path: string, opts: RequestOptions, retry: boolean): Promise<Response> {
  const { accessToken, tenantId } = useAuthStore.getState();
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.query ?? {}))
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (opts.tenantScoped !== false && tenantId) headers[TENANT_HEADER] = tenantId;
  if (opts.idempotencyKey) headers[IDEMPOTENCY_HEADER] = opts.idempotencyKey;

  let res: Response;
  try {
    res = await fetch(`/api/v1${path}${qs.size ? `?${qs}` : ''}`, {
      method: opts.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection.');
  }

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await refreshAccessToken()) return request(path, opts, false);
  }
  return res;
}

async function send<T>(
  path: string,
  opts: RequestOptions,
  retry = true,
): Promise<ApiSuccess<T, PaginationMeta | null>> {
  const res = await request(path, opts, retry);
  const body = (await res.json().catch(() => null)) as ApiSuccess<T> | ApiError | null;
  if (!res.ok || !body || !body.success) throw toError(res.status, body);
  return body;
}

function toError(status: number, body: ApiSuccess<unknown> | ApiError | null): ApiClientError {
  const err = body && !body.success ? body : null;
  return new ApiClientError(
    status,
    err?.error.code ?? 'INTERNAL_ERROR',
    err?.message ?? 'Unexpected error',
    err?.error.details ?? [],
  );
}

/** Saves a file from the API under the name the API gives it. */
async function download(path: string, query?: RequestOptions['query']): Promise<void> {
  const res = await request(path, { query }, true);
  if (!res.ok) throw toError(res.status, (await res.json().catch(() => null)) as ApiError | null);
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1];
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name ?? 'download';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const api = {
  get: async <T>(path: string, query?: RequestOptions['query']) =>
    (await send<T>(path, { query })).data,
  list: async <T>(path: string, query?: RequestOptions['query']) => {
    const res = await send<T[]>(path, { query });
    return { items: res.data, meta: res.meta as PaginationMeta };
  },
  post: async <T>(
    path: string,
    body?: unknown,
    opts: Omit<RequestOptions, 'body' | 'method'> = {},
  ) => (await send<T>(path, { ...opts, method: 'POST', body: body ?? {} })).data,
  patch: async <T>(path: string, body: unknown) =>
    (await send<T>(path, { method: 'PATCH', body })).data,
  put: async <T>(path: string, body: unknown) =>
    (await send<T>(path, { method: 'PUT', body })).data,
  delete: async <T>(path: string) => (await send<T>(path, { method: 'DELETE' })).data,
  download,
  /** Auth calls that must not attach a tenant header or auto-refresh. */
  auth: async <T>(path: string, body?: unknown) =>
    (await send<T>(path, { method: 'POST', body: body ?? {}, tenantScoped: false }, false)).data,
};

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.code === 'VALIDATION_ERROR' && err.details.length) {
      return (err.details as { field: string; messages: string[] }[])
        .map((d) => `${d.field}: ${d.messages.join(', ')}`)
        .join('; ');
    }
    return err.message;
  }
  return err instanceof Error ? err.message : 'Something went wrong';
}
