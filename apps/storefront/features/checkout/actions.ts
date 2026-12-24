'use server';

import type {
  AddressDto,
  CustomerOrderDto,
  OrderPaymentMethod,
  PaymentStartDto,
} from '@zylvexa/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { asCustomer } from '@/lib/customer';
import { type FormResult, toFormResult } from '@/lib/form-result';

export interface OrderInput {
  /** The total on the shopper's screen. The API refuses the order if the cart costs something else. */
  expectedTotal: string;
  paymentMethod: OrderPaymentMethod;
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
    body: input,
  });
  // Also after a refusal: prices or stock have changed, and the page must show the new ones.
  if (!result?.ok) {
    revalidatePath('/', 'layout');
    return toFormResult(result);
  }
  if (saveAddress) {
    // The order is placed, so a full address book must not look like a failure.
    await asCustomer('/account/addresses', { method: 'POST', body: input.shippingAddress }).catch(
      () => null,
    );
  }
  const { id } = result.data;
  if (input.paymentMethod === 'ONLINE') {
    // The order exists already. When the payment page does not open, the order page offers it again.
    const payment = await asCustomer<PaymentStartDto>(`/orders/${id}/pay`, {
      method: 'POST',
    }).catch(() => null);
    // Without a revalidation, which would show the empty cart while the payment page loads.
    if (payment?.ok && payment.data.redirectUrl) return { goTo: payment.data.redirectUrl };
  }
  revalidatePath('/', 'layout');
  redirect(`/account/orders/${id}?placed=1`);
}
