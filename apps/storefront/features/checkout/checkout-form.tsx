'use client';

import type {
  CustomerAddressDto,
  DeliveryZoneDto,
  OrderPaymentMethod,
  OrderTotalsDto,
  StorefrontTenantDto,
} from '@zylvexa/contracts';
import {
  addDecimal,
  currencyScale,
  deliveryFeeFor,
  roundMoney,
  subtractDecimal,
} from '@zylvexa/shared-utils';
import { Button, Field, Textarea } from '@zylvexa/ui';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { FormMessage } from '@/components/form-message';
import { Totals } from '@/components/totals';
import { text, useSubmit } from '@/components/use-submit';
import {
  type AddressDefaults,
  AddressFields,
  type Countries,
  readAddress,
} from '@/features/account/address-fields';
import { AddressText } from '@/features/account/address-text';
import { type OrderInput, placeOrder } from './actions';

const NEW = 'new';

export function CheckoutForm({
  totals,
  deliveryZones,
  canCheckout,
  addresses,
  defaults,
  countries,
  onlinePayment,
  summary,
}: {
  /** Of the cart, with the delivery fee for places without a zone. */
  totals: OrderTotalsDto;
  deliveryZones: DeliveryZoneDto[];
  canCheckout: boolean;
  addresses: CustomerAddressDto[];
  defaults: AddressDefaults;
  countries: Countries;
  onlinePayment: StorefrontTenantDto['onlinePayment'];
  /** The products of the order. */
  summary: ReactNode;
}) {
  const [choice, setChoice] = useState(addresses[0]?.id ?? NEW);
  const saved = addresses.find((a) => a.id === choice);
  const [method, setMethod] = useState<OrderPaymentMethod>(
    onlinePayment ? 'ONLINE' : 'CASH_ON_DELIVERY',
  );
  const [typed, setTyped] = useState({
    city: defaults.city ?? '',
    region: defaults.region ?? '',
  });
  // The fee depends on the address. The API works it out in the same way and refuses another total.
  const deliveryFee = roundMoney(
    deliveryFeeFor({ deliveryFee: totals.deliveryFee, deliveryZones }, saved ?? typed),
    totals.currency,
  );
  const total = addDecimal(
    subtractDecimal(totals.total, totals.deliveryFee),
    deliveryFee,
    currencyScale(totals.currency),
  );
  const attempt = useRef({ body: '', key: '' });

  const { result, pending, onSubmit } = useSubmit((form) => {
    const { id: _id, ...address } = saved ?? { id: '', ...readAddress(form) };
    const input: OrderInput = {
      expectedTotal: total,
      paymentMethod: method,
      shippingAddress: address,
      note: text(form, 'note') || undefined,
    };
    // A retry of the same order keeps its key, so a lost answer never leads to a second order.
    const body = JSON.stringify(input);
    if (attempt.current.body !== body) attempt.current = { body, key: crypto.randomUUID() };
    return placeOrder(input, attempt.current.key, !saved && form.has('saveAddress'));
  });

  /** The address fields keep their own values; only the place matters here. */
  const onInput = (event: FormEvent<HTMLFormElement>) => {
    const { name, value } = event.target as HTMLInputElement;
    if (name === 'city' || name === 'region') setTyped((place) => ({ ...place, [name]: value }));
  };

  return (
    <form method="post" onSubmit={onSubmit} onInput={onInput} className="grid gap-8 md:grid-cols-3">
      <div className="space-y-6 md:col-span-2">
        <h1 className="text-2xl font-bold">Checkout</h1>
        <fieldset className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
          <legend className="float-left mb-3 w-full font-semibold">Delivery address</legend>
          {addresses.length > 0 ? (
            <div className="clear-both space-y-2">
              {addresses.map((address) => (
                <label
                  key={address.id}
                  className="flex cursor-pointer gap-3 rounded-md border border-slate-200 p-3 has-checked:border-slate-900"
                >
                  <input
                    type="radio"
                    name="address"
                    value={address.id}
                    checked={choice === address.id}
                    onChange={() => setChoice(address.id)}
                  />
                  <AddressText address={address} countries={countries} />
                </label>
              ))}
              <label className="flex cursor-pointer gap-3 rounded-md border border-slate-200 p-3 text-sm has-checked:border-slate-900">
                <input
                  type="radio"
                  name="address"
                  value={NEW}
                  checked={choice === NEW}
                  onChange={() => setChoice(NEW)}
                />
                Another address
              </label>
            </div>
          ) : null}
          {saved ? null : (
            <div className="clear-both space-y-4">
              <AddressFields defaults={defaults} countries={countries} errors={result.fields} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="saveAddress" defaultChecked />
                Save this address for next time
              </label>
            </div>
          )}
        </fieldset>
        <section className="space-y-2 rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Payment</h2>
          {onlinePayment ? (
            <>
              <PaymentChoice value="ONLINE" method={method} onChange={setMethod}>
                <span className="block font-medium">Pay online</span>
                Card, mobile banking or internet banking. You pay on the page of SSLCommerz.
                {onlinePayment.isTest ? (
                  <span className="mt-1 block text-amber-800">
                    Test mode: no real money is taken.
                  </span>
                ) : null}
              </PaymentChoice>
              <PaymentChoice value="CASH_ON_DELIVERY" method={method} onChange={setMethod}>
                <span className="block font-medium">Cash on delivery</span>
                You pay when the order arrives.
              </PaymentChoice>
            </>
          ) : (
            <p className="text-sm">Cash on delivery. You pay when the order arrives.</p>
          )}
        </section>
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <Field label="Note for the store (optional)" htmlFor="note" error={result.fields?.note}>
            <Textarea id="note" name="note" maxLength={500} />
          </Field>
        </section>
      </div>
      <aside className="h-fit space-y-4 rounded-lg border border-slate-200 bg-white p-4">
        {summary}
        <Totals totals={{ ...totals, deliveryFee, total }} />
        <FormMessage result={result} />
        <Button type="submit" size="lg" className="w-full" disabled={pending || !canCheckout}>
          {pending ? 'Placing order…' : method === 'ONLINE' ? 'Place order and pay' : 'Place order'}
        </Button>
        {canCheckout ? null : (
          <p className="text-sm">
            This cart cannot be ordered right now.{' '}
            <Link href="/cart" className="underline">
              Review your cart
            </Link>
          </p>
        )}
      </aside>
    </form>
  );
}

function PaymentChoice({
  value,
  method,
  onChange,
  children,
}: {
  value: OrderPaymentMethod;
  method: OrderPaymentMethod;
  onChange: (value: OrderPaymentMethod) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer gap-3 rounded-md border border-slate-200 p-3 text-sm has-checked:border-slate-900">
      <input
        type="radio"
        name="paymentMethod"
        value={value}
        checked={method === value}
        onChange={() => onChange(value)}
      />
      <span>{children}</span>
    </label>
  );
}
