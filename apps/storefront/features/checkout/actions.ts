'use server';

import type { AddressDto, CustomerOrderDto } from '@zylvexa/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { asCustomer } from '@/lib/customer';
import { type FormResult, toFormResult } from '@/lib/form-result';

export interface OrderInput {
  /** The total on the shopper's screen. The API refuses the order if the cart costs something else. */
  expectedTotal: string;
  shippingAddress: AddressDto;
  note?: string;
}

/** `key` is the idempotency key: sending the same order twice with it creates one order. */
export async function placeOrder(
  input: OrderInput,
  key: string,
  saveAddress: boolean,
): Promise<FormResult> {
  const result = await asCustomer<CustomerOrderDto>('/checkout', {
    method: 'POST',
    idempotencyKey: key,
    body: { ...input, paymentMethod: 'CASH_ON_DELIVERY' },
  });
  // Also after a refusal: prices or stock have changed, and the page must show the new ones.
  revalidatePath('/', 'layout');
  if (!result?.ok) return toFormResult(result);
  if (saveAddress) {
    // The order is placed, so a full address book must not look like a failure.
    await asCustomer('/account/addresses', { method: 'POST', body: input.shippingAddress }).catch(
      () => null,
    );
  }
  redirect(`/account/orders/${result.data.id}?placed=1`);
}
