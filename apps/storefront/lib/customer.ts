import 'server-only';
import type {
  CartDto,
  CustomerAddressDto,
  CustomerDto,
  CustomerOrderDto,
  PaginationMeta,
} from '@zylvexa/contracts';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { type ApiResult, request, type RequestOptions } from './api';
import { getToken } from './session';

/** Sends a request as the signed-in customer. Null: nobody is signed in or the session has ended. */
export async function asCustomer<T>(
  path: string,
  options?: Omit<RequestOptions, 'token'>,
): Promise<ApiResult<T> | null> {
  const token = await getToken();
  if (!token) return null;
  const result = await request<T>(path, { ...options, token });
  return !result.ok && result.status === 401 ? null : result;
}

async function read<T>(path: string): Promise<{ data: T; meta: PaginationMeta | null } | null> {
  const result = await asCustomer<T>(path);
  if (result && !result.ok) throw new Error(`Storefront API error ${result.status}`);
  return result;
}

/** Null when nobody is signed in: the cart is then in the browser. */
export const getCart = cache(async () => (await read<CartDto>('/cart'))?.data ?? null);

export const getProfile = cache(async () => (await read<CustomerDto>('/account'))?.data ?? null);

export const getAddresses = async () =>
  (await read<CustomerAddressDto[]>('/account/addresses'))?.data ?? null;

export const getOrders = (page: number) =>
  read<CustomerOrderDto[]>(`/orders?page=${page}&pageSize=10`);

/**
 * `order` is null when the customer has no such order. `checkPayment` first asks the payment
 * provider for news, which is safe to repeat.
 */
export const getOrder = cache(
  async (id: string, checkPayment = false): Promise<{ order: CustomerOrderDto | null } | null> => {
    const path = `/orders/${encodeURIComponent(id)}`;
    const result = await (checkPayment
      ? asCustomer<CustomerOrderDto>(`${path}/payment-check`, { method: 'POST' })
      : asCustomer<CustomerOrderDto>(path));
    if (!result) return null;
    if (result.ok) return { order: result.data };
    // 400: the address holds something that is not an id.
    if (result.status === 404 || result.status === 400) return { order: null };
    throw new Error(`Storefront API error ${result.status}`);
  },
);

/** Sends visitors to the sign-in page, and back to `path` afterwards. */
export function orSignIn<T>(data: T | null, path: string): T {
  if (data === null) redirect(`/login?next=${encodeURIComponent(path)}`);
  return data;
}
