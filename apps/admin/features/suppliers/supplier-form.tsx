'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type SupplierDto } from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Field,
  Input,
} from '@zylvexa/ui';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, ApiClientError, errorMessage } from '@/lib/api-client';

const schema = z.object({
  name: z.string().trim().min(1, 'Required').max(160),
  contactName: z.string().trim().max(120),
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email').max(254)]),
  phone: z.string().trim().max(30),
  address: z.string().trim().max(500),
  taxNumber: z.string().trim().max(60),
  note: z.string().trim().max(500),
});
type Values = z.infer<typeof schema>;

const FIELDS: { name: keyof Values; label: string }[] = [
  { name: 'name', label: 'Name' },
  { name: 'contactName', label: 'Contact person' },
  { name: 'phone', label: 'Phone' },
  { name: 'email', label: 'Email' },
  { name: 'taxNumber', label: 'BIN / tax number' },
  { name: 'address', label: 'Address' },
  { name: 'note', label: 'Note' },
];

/** Creates a supplier, or edits the one passed in. */
export function SupplierForm({ supplier, onDone }: { supplier?: SupplierDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: supplier?.name ?? '',
      contactName: supplier?.contactName ?? '',
      email: supplier?.email ?? '',
      phone: supplier?.phone ?? '',
      address: supplier?.address ?? '',
      taxNumber: supplier?.taxNumber ?? '',
      note: supplier?.note ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (v: Values) => {
      // Cleared optional fields are stored as null, not as empty text.
      const { name, ...optional } = v;
      const body = {
        name,
        ...Object.fromEntries(Object.entries(optional).map(([k, val]) => [k, val || null])),
      };
      return supplier ? api.patch(`/suppliers/${supplier.id}`, body) : api.post('/suppliers', body);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      onDone();
    },
  });

  const submit = useSingleFlight(save.mutateAsync);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>{supplier ? `Edit ${supplier.name}` : 'New supplier'}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 md:grid-cols-3"
          onSubmit={handleSubmit((v) => submit(v))}
          noValidate
        >
          {save.error ? (
            <div className="md:col-span-3">
              <ErrorState
                message={
                  save.error instanceof ApiClientError && save.error.code === 'CONFLICT'
                    ? 'A supplier with this name already exists'
                    : errorMessage(save.error)
                }
              />
            </div>
          ) : null}
          {FIELDS.map((f) => (
            <Field
              key={f.name}
              label={f.label}
              htmlFor={f.name}
              error={formState.errors[f.name]?.message}
            >
              <Input id={f.name} {...register(f.name)} />
            </Field>
          ))}
          <div className="flex gap-2 md:col-span-3">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : supplier ? 'Save changes' : 'Create supplier'}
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
