'use client';

import type { CustomerAddressDto } from '@zylvexa/contracts';
import { Button } from '@zylvexa/ui';
import { useState, useTransition } from 'react';
import { FormMessage } from '@/components/form-message';
import { useSubmit } from '@/components/use-submit';
import type { FormResult } from '@/lib/form-result';
import { removeAddress, saveAddress } from './actions';
import { type AddressDefaults, AddressFields, type Countries, readAddress } from './address-fields';
import { AddressText } from './address-text';

const NEW = 'new';

export function AddressBook({
  addresses,
  defaults,
  countries,
}: {
  addresses: CustomerAddressDto[];
  defaults: AddressDefaults;
  countries: Countries;
}) {
  /** Id of the address being edited, or NEW. */
  const [editing, setEditing] = useState<string | null>(null);
  const [result, setResult] = useState<FormResult>({});
  const [pending, start] = useTransition();
  const remove = (id: string) =>
    start(async () =>
      setResult(
        await removeAddress(id).catch(() => ({
          error: 'The address could not be removed. Try again.',
        })),
      ),
    );
  const close = () => setEditing(null);

  return (
    <div className="space-y-3">
      <FormMessage result={result} />
      {addresses.length === 0 && editing !== NEW ? (
        <p className="text-sm text-slate-500">You have not saved an address yet.</p>
      ) : null}
      {addresses.map((address) =>
        editing === address.id ? (
          <AddressForm
            key={address.id}
            id={address.id}
            defaults={address}
            countries={countries}
            onClose={close}
          />
        ) : (
          <div
            key={address.id}
            className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4"
          >
            <AddressText address={address} countries={countries} />
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(address.id)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => remove(address.id)}
              >
                Remove
              </Button>
            </div>
          </div>
        ),
      )}
      {editing === NEW ? (
        <AddressForm id={null} defaults={defaults} countries={countries} onClose={close} />
      ) : (
        <Button variant="outline" onClick={() => setEditing(NEW)}>
          Add an address
        </Button>
      )}
    </div>
  );
}

function AddressForm({
  id,
  defaults,
  countries,
  onClose,
}: {
  id: string | null;
  defaults: AddressDefaults;
  countries: Countries;
  onClose: () => void;
}) {
  const { result, pending, onSubmit } = useSubmit(async (form) => {
    const outcome = await saveAddress(id, readAddress(form));
    if (outcome.ok) onClose();
    return outcome;
  });
  return (
    <form
      method="post"
      onSubmit={onSubmit}
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
    >
      <AddressFields defaults={defaults} countries={countries} errors={result.fields} />
      <FormMessage result={result} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          Save address
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
