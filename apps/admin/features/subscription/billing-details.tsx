'use client';

import { type BillingDetailsDto, type SubscriptionDto } from '@zylvexa/contracts';
import { useMutation } from '@tanstack/react-query';
import { Button, Card, CardContent, CardHeader, CardTitle, Field, Input } from '@zylvexa/ui';
import { useState } from 'react';
import { FormCard } from '@/components/form-card';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api } from '@/lib/api-client';

const FIELDS = [
  ['name', 'Name on the invoice', 160],
  ['phone', 'Phone', 30],
  ['address', 'Address', 200],
  ['city', 'City', 100],
] as const;

export function BillingDetails({
  details,
  onSaved,
}: {
  details: BillingDetailsDto | null;
  onSaved: (s: SubscriptionDto) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<BillingDetailsDto>(
    details ?? { name: '', phone: '', address: '', city: '' },
  );
  const { mutateAsync, isPending, error } = useMutation({
    mutationFn: (body: BillingDetailsDto) =>
      api.put<SubscriptionDto>('/subscription/billing-details', body),
    onSuccess: (s) => {
      setEditing(false);
      onSaved(s);
    },
  });
  const save = useSingleFlight(mutateAsync);

  if (!editing) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Billing details</CardTitle>
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            {details ? 'Edit' : 'Add'}
          </Button>
        </CardHeader>
        <CardContent className="break-words text-sm">
          {details ? (
            <>
              <p className="font-medium">{details.name}</p>
              <p>
                {details.address}, {details.city}
              </p>
              <p>{details.phone}</p>
            </>
          ) : (
            <p className="text-slate-500">Needed before you can pay. They appear on the invoice.</p>
          )}
        </CardContent>
      </Card>
    );
  }
  return (
    <FormCard
      title="Billing details"
      error={error}
      submitLabel="Save"
      isPending={isPending}
      disabled={Object.values(form).some((v) => !v.trim())}
      onSubmit={() => save(form)}
      onCancel={() => setEditing(false)}
    >
      <div className="grid gap-4 sm:grid-cols-2 md:col-span-3">
        {FIELDS.map(([key, label, max]) => (
          <Field key={key} label={label} htmlFor={`billing-${key}`}>
            <Input
              id={`billing-${key}`}
              maxLength={max}
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
            />
          </Field>
        ))}
      </div>
    </FormCard>
  );
}
