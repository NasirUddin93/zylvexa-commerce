'use client';

import { Button, Field, Input } from '@zylvexa/ui';
import { FormMessage } from '@/components/form-message';
import { text, useSubmit } from '@/components/use-submit';
import { type TrackResult, trackOrder } from './actions';
import { Parcel } from './parcel';
import { StatusBadge, Timeline } from './status';

export function TrackForm() {
  const { result, pending, onSubmit } = useSubmit<TrackResult>((form) =>
    trackOrder({ number: text(form, 'number'), phone: text(form, 'phone') }),
  );
  const order = 'order' in result ? result.order : undefined;
  return (
    <>
      {/* method: before the page is ready, the browser must not put the phone number in the address. */}
      <form
        method="post"
        onSubmit={onSubmit}
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
      >
        <Field label="Order number" htmlFor="number" error={result.fields?.number}>
          <Input
            id="number"
            name="number"
            placeholder="ORD-000123"
            autoComplete="off"
            required
            maxLength={30}
          />
        </Field>
        <Field
          label="Phone number of the delivery address"
          htmlFor="phone"
          error={result.fields?.phone}
        >
          <Input id="phone" name="phone" type="tel" autoComplete="tel" required maxLength={30} />
        </Field>
        <FormMessage result={result} />
        <Button type="submit" disabled={pending}>
          Track order
        </Button>
      </form>
      {order ? (
        <section
          aria-live="polite"
          className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
        >
          <h2 className="flex flex-wrap items-center gap-2 font-semibold">
            {order.number} <StatusBadge status={order.status} />
          </h2>
          {order.shipment ? <Parcel shipment={order.shipment} /> : null}
          <Timeline entries={order.timeline} />
        </section>
      ) : null}
    </>
  );
}
