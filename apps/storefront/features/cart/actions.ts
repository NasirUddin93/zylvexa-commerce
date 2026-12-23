'use server';

import { revalidatePath } from 'next/cache';
import { asCustomer, getCart } from '@/lib/customer';
import { type FormResult, toFormResult } from '@/lib/form-result';
import { MAX_QUANTITY } from './limits';

async function change(method: 'PUT' | 'DELETE', variantId: string, body?: object) {
  const path = `/cart/items/${encodeURIComponent(variantId)}`;
  const result = toFormResult(await asCustomer(path, { method, body }));
  // The header of every page shows the number of items.
  revalidatePath('/', 'layout');
  return result;
}

export async function addToCart(variantId: string): Promise<FormResult> {
  const line = (await getCart())?.items.find((item) => item.variantId === variantId);
  const quantity = Math.min((line?.quantity ?? 0) + 1, MAX_QUANTITY);
  return change('PUT', variantId, { quantity });
}

export async function setQuantity(variantId: string, quantity: number): Promise<FormResult> {
  return change('PUT', variantId, { quantity });
}

export async function removeFromCart(variantId: string): Promise<FormResult> {
  return change('DELETE', variantId);
}
