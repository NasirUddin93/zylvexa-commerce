'use client';

import type { AddressDto } from '@zylvexa/contracts';
import { Field, Input, Select } from '@zylvexa/ui';
import { text } from '@/components/use-submit';

/** Country names by code. */
export type Countries = Record<string, string>;

export type AddressDefaults = Partial<AddressDto>;

export function AddressFields({
  defaults,
  countries,
  errors = {},
}: {
  defaults: AddressDefaults;
  countries: Countries;
  errors?: Record<string, string>;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Recipient" htmlFor="recipientName" error={errors.recipientName}>
        <Input
          id="recipientName"
          name="recipientName"
          autoComplete="shipping name"
          defaultValue={defaults.recipientName}
          required
          minLength={2}
          maxLength={120}
        />
      </Field>
      <Field label="Phone" htmlFor="phone" error={errors.phone}>
        <Input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="shipping tel"
          defaultValue={defaults.phone}
          required
          maxLength={30}
        />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Address" htmlFor="line1" error={errors.line1}>
          <Input
            id="line1"
            name="line1"
            autoComplete="shipping address-line1"
            placeholder="House number and street"
            defaultValue={defaults.line1}
            required
            maxLength={200}
          />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Apartment, floor or area (optional)" htmlFor="line2" error={errors.line2}>
          <Input
            id="line2"
            name="line2"
            autoComplete="shipping address-line2"
            defaultValue={defaults.line2 ?? ''}
            maxLength={200}
          />
        </Field>
      </div>
      <Field label="City" htmlFor="city" error={errors.city}>
        <Input
          id="city"
          name="city"
          autoComplete="shipping address-level2"
          defaultValue={defaults.city}
          required
          maxLength={100}
        />
      </Field>
      <Field label="District or state (optional)" htmlFor="region" error={errors.region}>
        <Input
          id="region"
          name="region"
          autoComplete="shipping address-level1"
          defaultValue={defaults.region ?? ''}
          maxLength={100}
        />
      </Field>
      <Field label="Postal code (optional)" htmlFor="postalCode" error={errors.postalCode}>
        <Input
          id="postalCode"
          name="postalCode"
          autoComplete="shipping postal-code"
          defaultValue={defaults.postalCode ?? ''}
          maxLength={20}
        />
      </Field>
      <Field label="Country" htmlFor="countryCode" error={errors.countryCode}>
        <Select
          id="countryCode"
          name="countryCode"
          autoComplete="shipping country"
          defaultValue={defaults.countryCode ?? ''}
          required
        >
          <option value="" disabled>
            Choose a country
          </option>
          {Object.entries(countries).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}

export function readAddress(form: FormData): AddressDto {
  return {
    recipientName: text(form, 'recipientName'),
    phone: text(form, 'phone'),
    line1: text(form, 'line1'),
    line2: text(form, 'line2') || null,
    city: text(form, 'city'),
    region: text(form, 'region') || null,
    postalCode: text(form, 'postalCode') || null,
    countryCode: text(form, 'countryCode'),
  };
}
