'use server';

import type { OrderReturnReason, OrderTrackingDto, PaymentStartDto } from '@zylvexa/contracts';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { request } from '@/lib/api';
import { asCustomer } from '@/lib/customer';
import { type FormResult, toFormResult } from '@/lib/form-result';

export async function cancelOrder(id: string): Promise<FormResult> {
  const result = await asCustomer(`/orders/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    idempotencyKey: randomUUID(),
  });
  // Also after a refusal: the store may just have confirmed the order.
  revalidatePath('/account/orders', 'layout');
  return toFormResult(result);
}

export interface ReturnInput {
  reason: OrderReturnReason;
  note?: string;
  items: { variantId: string; quantity: number }[];
}

/** `key` is the idempotency key: a repeated click asks for one return. */
export async function requestReturn(
  id: string,
  input: ReturnInput,
  key: string,
): Promise<FormResult> {
  const result = await asCustomer(`/orders/${encodeURIComponent(id)}/returns`, {
    method: 'POST',
    idempotencyKey: key,
    body: input,
  });
  revalidatePath('/account/orders', 'layout');
  return toFormResult(result);
}

/** Leads to the payment page of the provider, or back to an order that turns out to be paid. */
export async function payOrder(id: string): Promise<FormResult> {
  const result = await asCustomer<PaymentStartDto>(`/orders/${encodeURIComponent(id)}/pay`, {
    method: 'POST',
  });
  if (result?.ok && result.data.redirectUrl) return { goTo: result.data.redirectUrl };
  revalidatePath('/account/orders', 'layout');
  if (!result?.ok) return toFormResult(result);
  redirect(`/account/orders/${encodeURIComponent(id)}?returned=1`);
}

export interface TrackResult extends FormResult {
  order?: OrderTrackingDto;
}

export async function trackOrder(input: { number: string; phone: string }): Promise<TrackResult> {
  const result = await request<OrderTrackingDto>('/orders/track', { method: 'POST', body: input });
  if (result.ok) return { ok: true, order: result.data };
  if (result.status === 404) return { error: 'No order has this number and phone number.' };
  return toFormResult(result);
}
