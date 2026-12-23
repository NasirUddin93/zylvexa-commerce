import type { Metadata } from 'next';
import { AddressBook } from '@/features/account/address-book';
import { getStore } from '@/lib/api';
import { COUNTRIES, homeCountry } from '@/lib/countries';
import { getAddresses, getProfile, orSignIn } from '@/lib/customer';

export const metadata: Metadata = { title: 'Your addresses', robots: { index: false } };

export default async function AddressesPage() {
  const [store, profile, addresses] = await Promise.all([getStore(), getProfile(), getAddresses()]);
  const { name, phone } = orSignIn(profile, '/account/addresses');
  return (
    <>
      <h1 className="text-2xl font-bold">Your addresses</h1>
      <AddressBook
        addresses={orSignIn(addresses, '/account/addresses')}
        defaults={{
          recipientName: name,
          phone: phone ?? undefined,
          countryCode: homeCountry(store?.currency ?? ''),
        }}
        countries={COUNTRIES}
      />
    </>
  );
}
