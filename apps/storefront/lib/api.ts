import 'server-only';
import {
  type ApiError,
  type ApiResponse,
  IDEMPOTENCY_HEADER,
  type PaginationMeta,
  STOREFRONT_HOST_HEADER,
  type StorefrontTenantDto,
} from '@zylvexa/contracts';
import { headers } from 'next/headers';
import { cache } from 'react';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export interface PublicVariant {
  id: string;
  sku: string;
  name: string;
  price: string;
  currency: string;
  attributes: Record<string, string>;
  inStock: boolean;
}

export interface PublicProduct {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: { name: string; slug: string } | null;
  brand: { name: string; slug: string } | null;
  images: { url: string; alt: string | null }[];
  variants: PublicVariant[];
}

/** The request host; the API validates it against tenant subdomains and verified custom domains. */
export async function requestHost(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-host') ?? h.get('host') ?? '';
}

export type ApiResult<T> =
  | { ok: true; data: T; meta: PaginationMeta | null }
  | { ok: false; status: number; error: ApiError };

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Session token of the customer. */
  token?: string;
  idempotencyKey?: string;
}

/** Sends one request to the storefront API. A refusal (4xx) is returned; a failure is thrown. */
export async function request<T>(
  path: string,
  { method = 'GET', body, token, idempotencyKey }: RequestOptions = {},
): Promise<ApiResult<T>> {
  const forwardedFor = (await headers()).get('x-forwarded-for');
  const res = await fetch(`${API}/api/v1/storefront${path}`, {
    method,
    headers: {
      [STOREFRONT_HOST_HEADER]: await requestHost(),
      // The API limits requests per IP address. Without the shopper's own address, every shopper of
      // every store would share the limit of this server.
      ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(idempotencyKey ? { [IDEMPOTENCY_HEADER]: idempotencyKey } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    // The API caches per tenant in Redis; keep Next's data cache out of the way of host-based routing.
    cache: 'no-store',
  });
  if (res.status >= 500) throw new Error(`Storefront API error ${res.status}`);
  const json = (await res.json()) as ApiResponse<T>;
  return json.success
    ? { ok: true, data: json.data, meta: json.meta }
    : { ok: false, status: res.status, error: json };
}

/** Reads public data. Null when it does not exist. */
async function call<T>(path: string) {
  const result = await request<T>(path);
  if (result.ok) return result;
  if (result.status === 404) return null;
  throw new Error(`Storefront API error ${result.status}`);
}

export const getStore = cache(
  async (): Promise<StorefrontTenantDto | null> =>
    (await call<StorefrontTenantDto>('/tenant'))?.data ?? null,
);

export async function getProducts(params: {
  page?: number;
  search?: string;
  category?: string;
  pageSize?: number;
}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== '' && qs.set(k, String(v)));
  const res = await call<PublicProduct[]>(`/products?${qs}`);
  return { items: res?.data ?? [], meta: res?.meta ?? null };
}

export const getProduct = cache(
  async (slug: string) =>
    (await call<PublicProduct>(`/products/${encodeURIComponent(slug)}`))?.data ?? null,
);

export const getCategories = cache(
  async () =>
    (
      await call<{ id: string; name: string; slug: string; parentId: string | null }[]>(
        '/categories',
      )
    )?.data ?? [],
);
