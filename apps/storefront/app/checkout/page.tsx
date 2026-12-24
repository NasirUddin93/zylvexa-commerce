import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { OrderItems } from '@/components/order-items';
import { CheckoutForm } from '@/features/checkout/checkout-form';
import { getStore } from '@/lib/api';
import { COUNTRIES, homeCountry } from '@/lib/countries';
import { getAddresses, getCart, getProfile, orSignIn } from '@/lib/customer';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

export default async function CheckoutPage() {
  const [cart, profile, addresses, store] = await Promise.all([
    getCart(),
    getProfile(),
    getAddresses(),
    getStore(),
  ]);
  const { items, canCheckout, deliveryZones, ...totals } = orSignIn(cart, '/checkout');
  const { name, phone } = orSignIn(profile, '/checkout');
  if (items.length === 0) redirect('/cart');

  return (
    <CheckoutForm
      totals={totals}
      deliveryZones={deliveryZones}
      canCheckout={canCheckout}
      addresses={orSignIn(addresses, '/checkout')}
      defaults={{
        recipientName: name,
        phone: phone ?? undefined,
        countryCode: homeCountry(totals.currency),
      }}
      countries={COUNTRIES}
      onlinePayment={store?.onlinePayment ?? null}
      summary={
        <>
          <h2 className="font-semibold">Your order</h2>
          <OrderItems
            items={items.filter((item) => item.issue !== 'UNAVAILABLE')}
            currency={totals.currency}
          />
        </>
      }
    />
  );
}
