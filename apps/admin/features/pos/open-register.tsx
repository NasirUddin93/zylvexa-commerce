'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, type PosSessionDto, type PosTerminalDto } from '@zylvexa/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Select,
} from '@zylvexa/ui';
import { useState } from 'react';
import { useIdempotentPost } from '@/hooks/use-idempotent-post';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';
import { AMOUNT_HINT, parseMoney } from '@/lib/money';
import { refreshPos } from './shared';

/** Starts a cashier session on a free terminal. */
export function OpenRegister({ currency }: { currency: string }) {
  const can = useCan();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ terminalId: '', openingCash: '' });
  const terminals = useQuery({
    queryKey: ['pos', 'terminals'],
    queryFn: () => api.get<PosTerminalDto[]>('/pos/terminals'),
  });
  // Refreshes after a failure too: someone else may have taken the terminal.
  const open = useIdempotentPost<PosSessionDto>('/pos/sessions', {
    onSettled: () => refreshPos(queryClient),
  });

  if (terminals.isLoading) return <LoadingState />;
  if (terminals.error) return <ErrorState message={errorMessage(terminals.error)} />;
  const active = terminals.data?.filter((t) => t.isActive) ?? [];
  if (!active.length) {
    return (
      <EmptyState
        title="No terminal to sell from"
        description={
          can(PERMISSIONS.POS_MANAGE)
            ? 'Add one in the Terminals tab. A terminal is one till in one warehouse.'
            : 'Ask a manager to add a terminal for your branch.'
        }
      />
    );
  }
  const openingCash = parseMoney(form.openingCash, currency);

  return (
    <Card className="max-w-lg">
      <CardHeader>
        <CardTitle>Open the register</CardTitle>
        <CardDescription>Count the cash in the drawer before the first sale.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (openingCash) open.submit({ terminalId: form.terminalId, openingCash });
          }}
        >
          {open.error ? <ErrorState message={errorMessage(open.error)} /> : null}
          <Field label="Terminal" htmlFor="terminalId">
            <Select
              id="terminalId"
              required
              value={form.terminalId}
              onChange={(e) => setForm({ ...form, terminalId: e.target.value })}
            >
              <option value="">Select…</option>
              {active.map((t) => (
                <option key={t.id} value={t.id} disabled={!!t.openSession}>
                  {t.name} ({t.code}) · {t.warehouseName}
                  {t.openSession ? ` · in use by ${t.openSession.cashierName}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={`Cash in the drawer (${currency})`}
            htmlFor="openingCash"
            error={form.openingCash && !openingCash ? AMOUNT_HINT : undefined}
          >
            <Input
              id="openingCash"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={form.openingCash}
              onChange={(e) => setForm({ ...form, openingCash: e.target.value })}
            />
          </Field>
          <Button type="submit" disabled={open.isPending || !form.terminalId || !openingCash}>
            {open.isPending ? 'Opening…' : 'Open register'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
