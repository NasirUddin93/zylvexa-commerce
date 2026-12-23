'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type SupplierBalanceDto, type SupplierPaymentDto } from '@zylvexa/contracts';
import { compareDecimal, formatMoney } from '@zylvexa/shared-utils';
import {
  Badge,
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
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@zylvexa/ui';
import { useState } from 'react';
import { DocumentList } from '@/components/document-list';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { humanize } from '@/lib/format';
import { PaymentForm } from './payment-form';
import { refreshPurchases } from './shared';

type Panel =
  { kind: 'pay'; owed?: SupplierBalanceDto } | { kind: 'void'; payment: SupplierPaymentDto };

/** What is owed to each supplier, and the payments made to them. */
export function SupplierPayments() {
  const [panel, setPanel] = useState<Panel | null>(null);
  const balances = useQuery({
    queryKey: ['purchases', 'balances'],
    queryFn: () => api.get<SupplierBalanceDto[]>('/supplier-balances'),
  });
  const open = (balances.data ?? []).filter((b) => compareDecimal(b.balance, '0') !== 0);
  const show = (next: Panel) => {
    setPanel(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      {panel?.kind === 'pay' ? (
        <PaymentForm
          key={panel.owed?.supplierId ?? 'new'}
          owed={panel.owed}
          balances={balances.data ?? []}
          onDone={() => setPanel(null)}
        />
      ) : null}
      {panel?.kind === 'void' ? (
        <VoidPayment key={panel.payment.id} payment={panel.payment} onDone={() => setPanel(null)} />
      ) : null}

      <Card className="mb-6">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Supplier balances</CardTitle>
            <CardDescription>
              Goods received, less returns and payments, for all branches. Including tax.
            </CardDescription>
          </div>
          <Button variant="outline" disabled={!balances.data} onClick={() => show({ kind: 'pay' })}>
            Record payment
          </Button>
        </CardHeader>
        {balances.isLoading ? (
          <LoadingState />
        ) : balances.error ? (
          <ErrorState message={errorMessage(balances.error)} />
        ) : !open.length ? (
          <div className="p-4">
            <EmptyState title="Nothing is owed to suppliers" />
          </div>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Supplier</TH>
                <TH className="text-right">Received</TH>
                <TH className="text-right">Returned</TH>
                <TH className="text-right">Paid</TH>
                <TH className="text-right">Balance</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {open.map((b) => {
                const owing = compareDecimal(b.balance, '0') > 0;
                return (
                  <TR key={`${b.supplierId}:${b.currency}`}>
                    <TD className="font-medium text-slate-900">{b.supplierName}</TD>
                    {[b.received, b.returned, b.paid].map((value, i) => (
                      <TD key={i} className="whitespace-nowrap text-right tabular-nums">
                        {formatMoney(value, b.currency)}
                      </TD>
                    ))}
                    <TD className="whitespace-nowrap text-right font-medium tabular-nums">
                      {owing ? (
                        formatMoney(b.balance, b.currency)
                      ) : (
                        <>
                          {formatMoney(b.balance.slice(1), b.currency)}{' '}
                          <Badge variant="secondary">Advance</Badge>
                        </>
                      )}
                    </TD>
                    <TD className="text-right">
                      {owing ? (
                        <Button size="sm" onClick={() => show({ kind: 'pay', owed: b })}>
                          Pay
                        </Button>
                      ) : null}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      <DocumentList<SupplierPaymentDto>
        scope="purchases"
        path="/supplier-payments"
        searchLabel="Search payment, supplier or reference"
        empty="No supplier payments yet"
        columns={[
          { header: 'Payment', cell: (p) => <span className="whitespace-nowrap">{p.number}</span> },
          { header: 'Paid on', cell: (p) => <span className="whitespace-nowrap">{p.paidOn}</span> },
          { header: 'Supplier', cell: (p) => p.supplierName },
          { header: 'Method', cell: (p) => humanize(p.method) },
          { header: 'Reference', cell: (p) => p.reference ?? '—' },
          {
            header: 'Note',
            cell: (p) => (p.voidedAt ? `Voided: ${p.voidReason}` : (p.note ?? '—')),
          },
          {
            header: 'Amount',
            right: true,
            cell: (p) => (
              <span className={p.voidedAt ? 'text-slate-400 line-through' : undefined}>
                {formatMoney(p.amount, p.currency)}
              </span>
            ),
          },
          {
            header: '',
            right: true,
            cell: (p) =>
              p.voidedAt ? (
                <Badge variant="danger">Voided</Badge>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Void ${p.number}`}
                  onClick={() => show({ kind: 'void', payment: p })}
                >
                  Void
                </Button>
              ),
          },
        ]}
      />
    </>
  );
}

function VoidPayment({ payment: p, onDone }: { payment: SupplierPaymentDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const run = useMutation({
    mutationFn: (_: void) => api.post(`/supplier-payments/${p.id}/void`, { reason: reason.trim() }),
    onSuccess: onDone,
    // Also refresh after a failure: someone else may have voided it.
    onSettled: () => refreshPurchases(queryClient),
  });
  const start = useSingleFlight(run.mutateAsync);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Void {p.number}</CardTitle>
        <CardDescription>
          {formatMoney(p.amount, p.currency)} to {p.supplierName} will no longer count as paid. This
          cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {run.error ? <ErrorState message={errorMessage(run.error)} /> : null}
        <Field label="Reason" htmlFor="voidReason">
          <Input
            id="voidReason"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
        <div className="flex gap-2">
          <Button
            variant="destructive"
            disabled={run.isPending || !reason.trim()}
            onClick={() => start()}
          >
            Void payment
          </Button>
          <Button variant="ghost" onClick={onDone}>
            Go back
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
