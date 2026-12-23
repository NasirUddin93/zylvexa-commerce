'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SUPPLIER_PAYMENT_METHODS, type SupplierBalanceDto } from '@zylvexa/contracts';
import { compareDecimal, formatMoney } from '@zylvexa/shared-utils';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
  Select,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api-client';
import { humanize, localDate } from '@/lib/format';
import { fetchActiveSuppliers, refreshPurchases } from './shared';

const schema = z.object({
  supplierId: z.string().min(1, 'Choose a supplier'),
  amount: z
    .string()
    .trim()
    .regex(/^(?=.*[1-9])\d{1,15}(\.\d{1,4})?$/, 'Use a number above 0, like 1250.00'),
  method: z.enum(SUPPLIER_PAYMENT_METHODS),
  paidOn: z
    .string()
    .min(1, 'Choose a date')
    .refine((d) => d <= localDate(new Date()), 'Cannot be in the future'),
  reference: z.string().trim().max(100),
  note: z.string().trim().max(500),
});
type Values = z.infer<typeof schema>;

/** Records a payment that was already made; `owed` preselects a supplier and what is owed. */
export function PaymentForm({
  owed,
  balances,
  onDone,
}: {
  owed?: SupplierBalanceDto;
  balances: SupplierBalanceDto[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  // One key per opened form, so retrying after a lost response cannot record the payment twice.
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const suppliers = useQuery({
    queryKey: ['suppliers', 'active'],
    queryFn: fetchActiveSuppliers,
  });
  const { register, control, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      supplierId: owed?.supplierId ?? '',
      amount: owed?.balance ?? '',
      method: 'CASH',
      paidOn: localDate(new Date()),
      reference: '',
      note: '',
    },
  });
  const save = useMutation({
    mutationFn: ({ reference, note, ...v }: Values) =>
      api.post(
        '/supplier-payments',
        { ...v, reference: reference || undefined, note: note || undefined },
        { idempotencyKey },
      ),
    onSuccess: async () => {
      await refreshPurchases(queryClient);
      onDone();
    },
  });
  const submit = useSingleFlight(save.mutateAsync);

  // Inactive suppliers can still be owed money, so they are added from the balances.
  const options = new Map((suppliers.data ?? []).map((s) => [s.id, s.name]));
  for (const b of balances) options.set(b.supplierId, b.supplierName);
  const sorted = [...options].sort((a, b) => a[1].localeCompare(b[1]));

  const [supplierId, amount] = useWatch({ control, name: ['supplierId', 'amount'] });
  const balance = balances.find((b) => b.supplierId === supplierId);
  const overpaid =
    schema.shape.amount.safeParse(amount).success &&
    compareDecimal(amount.trim(), balance?.balance ?? '0') > 0;

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Record payment</CardTitle>
        <CardDescription>
          Records money you have already paid. It does not send any money.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 md:grid-cols-3"
          onSubmit={handleSubmit((v) => submit(v))}
          // A changed form is a different payment, so it needs a new key.
          onChange={() => save.isError && setIdempotencyKey(newIdempotencyKey())}
          noValidate
        >
          {save.error || suppliers.error ? (
            <div className="md:col-span-3">
              <ErrorState message={errorMessage(save.error ?? suppliers.error)} />
            </div>
          ) : null}
          <Field label="Supplier" htmlFor="supplierId" error={formState.errors.supplierId?.message}>
            {/* Remounted when options arrive, because a select cannot show a value it lacks. */}
            <Select id="supplierId" key={sorted.length} {...register('supplierId')}>
              <option value="">Select…</option>
              {sorted.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Amount" htmlFor="amount" error={formState.errors.amount?.message}>
            <Input id="amount" inputMode="decimal" {...register('amount')} />
          </Field>
          <Field label="Paid on" htmlFor="paidOn" error={formState.errors.paidOn?.message}>
            <Input id="paidOn" type="date" max={localDate(new Date())} {...register('paidOn')} />
          </Field>
          <Field label="Method" htmlFor="method" error={formState.errors.method?.message}>
            <Select id="method" {...register('method')}>
              {SUPPLIER_PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {humanize(m)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Cheque or transaction no."
            htmlFor="reference"
            error={formState.errors.reference?.message}
          >
            <Input id="reference" {...register('reference')} />
          </Field>
          <Field label="Note" htmlFor="note" error={formState.errors.note?.message}>
            <Input id="note" {...register('note')} />
          </Field>
          {supplierId ? (
            <p className="text-sm text-slate-600 md:col-span-3" role="status">
              {balance ? <BalanceText balance={balance} /> : 'Nothing is owed to this supplier.'}
              {overpaid
                ? ' This payment is more than you owe; the rest is kept as an advance.'
                : ''}
            </p>
          ) : null}
          <div className="flex gap-2 md:col-span-3">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Record payment'}
            </Button>
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function BalanceText({ balance: b }: { balance: SupplierBalanceDto }) {
  const sign = compareDecimal(b.balance, '0');
  if (sign === 0) return 'Nothing is owed to this supplier.';
  return sign > 0
    ? `You owe ${formatMoney(b.balance, b.currency)}.`
    : `You have already paid ${formatMoney(b.balance.slice(1), b.currency)} in advance.`;
}
