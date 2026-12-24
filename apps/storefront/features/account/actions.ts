'use server';

import type { AddressDto, CustomerSessionDto } from '@zylvexa/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { request } from '@/lib/api';
import { asCustomer } from '@/lib/customer';
import { type FormResult, toFormResult } from '@/lib/form-result';
import { endSession, startSession } from '@/lib/session';

// The API validates everything these actions receive.

interface GuestItem {
  variantId: string;
  quantity: number;
}

export interface EnterResult extends FormResult {
  /** The browser's cart is now part of the customer's cart. */
  cartMerged?: boolean;
}

async function enter(path: string, input: object, items: GuestItem[]): Promise<EnterResult> {
  const result = await request<CustomerSessionDto>(path, { method: 'POST', body: input });
  if (!result.ok) return toFormResult(result);
  const { token } = result.data;
  await startSession(result.data);
  if (items.length === 0) return { ok: true };
  // Signing in succeeded, so a failure here must not look like a failed sign-in.
  const merge = await request('/cart/merge', { method: 'POST', token, body: { items } }).catch(
    () => null,
  );
  return { ok: true, cartMerged: merge?.ok ?? false };
}

export async function signIn(input: { email: string; password: string }, items: GuestItem[]) {
  return enter('/auth/login', input, items);
}

export async function register(
  input: { name: string; email: string; phone?: string; password: string },
  items: GuestItem[],
) {
  return enter('/auth/register', input, items);
}

export async function requestPasswordReset(email: string): Promise<FormResult> {
  return toFormResult(await request('/auth/forgot-password', { method: 'POST', body: { email } }));
}

export async function resetPassword(input: {
  token: string;
  password: string;
}): Promise<FormResult> {
  return toFormResult(await request('/auth/reset-password', { method: 'POST', body: input }));
}

export async function signOut(): Promise<void> {
  // The cookie goes even if the API cannot be reached.
  await asCustomer('/auth/logout', { method: 'POST' }).catch(() => null);
  await endSession();
  revalidatePath('/', 'layout');
  redirect('/');
}

async function change(path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: object) {
  const result = toFormResult(await asCustomer(path, { method, body }));
  revalidatePath('/account', 'layout');
  return result;
}

export async function updateProfile(input: { name: string; phone: string | null }) {
  return change('/account', 'PATCH', input);
}

export async function changePassword(input: { currentPassword: string; newPassword: string }) {
  return change('/account/password', 'POST', input);
}

/** Without an id the address is new. */
export async function saveAddress(id: string | null, address: AddressDto) {
  return id
    ? change(`/account/addresses/${encodeURIComponent(id)}`, 'PUT', address)
    : change('/account/addresses', 'POST', address);
}

export async function removeAddress(id: string) {
  return change(`/account/addresses/${encodeURIComponent(id)}`, 'DELETE');
}
