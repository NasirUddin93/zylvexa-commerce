'use server';

import type { OrderTrackingDto } from '@zylvexa/contracts';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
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

export interface TrackResult extends FormResult {
  order?: OrderTrackingDto;
}

export async function trackOrder(input: { number: string; phone: string }): Promise<TrackResult> {
  const result = await request<OrderTrackingDto>('/orders/track', { method: 'POST', body: input });
  if (result.ok) return { ok: true, order: result.data };
  if (result.status === 404) return { error: 'No order has this number and phone number.' };
  return toFormResult(result);
}
