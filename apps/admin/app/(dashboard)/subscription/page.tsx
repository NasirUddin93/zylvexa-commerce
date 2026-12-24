'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type PaymentStartDto,
  PERMISSIONS,
  PLAN_LIMITS,
  type SubscriptionDto,
  type SubscriptionInvoiceDto,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@zylvexa/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DataTable } from '@/components/data-table';
import { PageHeader } from '@/components/page-header';
import { BillingDetails } from '@/features/subscription/billing-details';
import { type PlanChoice, Plans } from '@/features/subscription/plans';
import { formatDay, LIMITS, PER, STATUS } from '@/features/subscription/shared';
import { useCan } from '@/hooks/use-me';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { api, errorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

type Action =
  | { path: 'plan'; body: PlanChoice }
  | { path: 'cancel' | 'resume' | 'payment-check'; body?: never };

export default function SubscriptionPage() {
  const tenantId = useAuthStore((state) => state.tenantId);
  const allowed = useCan()(PERMISSIONS.SUBSCRIPTION_MANAGE);
  if (!allowed)
    return (
      <EmptyState
        title="You cannot see the subscription"
        description="Ask the owner of this business."
      />
    );
  return <Subscription key={tenantId} />;
}

function Subscription() {
  const queryClient = useQueryClient();
  const tenantId = useAuthStore((state) => state.tenantId);
  const queryKey = ['subscription', tenantId];
  const invoicesKey = ['subscription-invoices', tenantId];
  const query = useQuery({ queryKey, queryFn: () => api.get<SubscriptionDto>('/subscription') });
  const invoices = useQuery({
    queryKey: invoicesKey,
    queryFn: () => api.get<SubscriptionInvoiceDto[]>('/subscription/invoices'),
  });
  const store = (s: SubscriptionDto) => {
    queryClient.setQueryData(queryKey, s);
    void queryClient.invalidateQueries({ queryKey: invoicesKey });
    // The banner on every page.
    void queryClient.invalidateQueries({ queryKey: ['me'] });
  };
  const action = useMutation({
    mutationFn: ({ path, body }: Action) =>
      api.post<SubscriptionDto>(`/subscription/${path}`, body),
    onSuccess: store,
  });
  const run = useSingleFlight(action.mutateAsync);
  const pay = useMutation({
    mutationFn: (id: string) => api.post<PaymentStartDto>(`/subscription/invoices/${id}/pay`),
    onSuccess: ({ redirectUrl }) => {
      if (redirectUrl) window.location.assign(redirectUrl);
      else void queryClient.invalidateQueries({ queryKey });
    },
  });
  const startPayment = useSingleFlight(pay.mutateAsync);

  const [returned, setReturned] = useState(false);
  useEffect(() => {
    // Back from the payment page. Ask what happened, once, also when the page is reloaded later.
    if (!new URLSearchParams(window.location.search).has('returned')) return;
    window.history.replaceState(null, '', '/subscription');
    setReturned(true);
    run({ path: 'payment-check' });
  }, []);

  if (query.isLoading) return <LoadingState />;
  if (query.error || !query.data) return <ErrorState message={errorMessage(query.error)} />;
  const s = query.data;
  const invoice = s.openInvoice;
  const busy = action.isPending || pay.isPending || (pay.isSuccess && !!pay.data.redirectUrl);
  const error = action.error ?? pay.error;
  // A smaller plan that was chosen, but is not paid yet, limits the business already.
  const planLimits = s.plans.find((p) => p.code === s.planCode)?.limits;
  const isLimitedEarly =
    !!planLimits && PLAN_LIMITS.some((key) => planLimits[key] !== s.limits[key]);
  const ended = s.status === 'SUSPENDED' || s.status === 'CANCELLED';

  return (
    <div className="space-y-6">
      <PageHeader title="Subscription" description="Your plan at Zylvexa and what it costs" />
      {error ? <ErrorState message={errorMessage(error)} /> : null}
      {returned && !action.isPending && !error ? (
        <p role="status" className="rounded-md border border-slate-200 bg-white p-4 text-sm">
          {s.status === 'ACTIVE' && !invoice
            ? 'Thank you. Your payment has arrived.'
            : s.payment === 'PENDING'
              ? 'Your payment has not arrived yet. This can take a few minutes.'
              : 'Nothing was paid. You can try again.'}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>
              {s.planName}
              {s.status === 'TRIALING' ? '' : `, per ${PER[s.interval]}`}
            </CardTitle>
            <Badge variant={STATUS[s.status].variant}>{STATUS[s.status].label}</Badge>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <p>{explain(s)}</p>
            {s.next ? (
              <p>
                From then on: {s.next.planName}, per {PER[s.next.interval]}. Its limits count
                already.
              </p>
            ) : null}
            {!s.next && invoice && isLimitedEarly ? (
              <p>You chose {invoice.planName}, so its limits count already.</p>
            ) : null}
            <dl className="space-y-1">
              {PLAN_LIMITS.map((key) => (
                <div key={key} className="flex justify-between gap-4">
                  <dt className="text-slate-600">{LIMITS[key].label}</dt>
                  <dd className="shrink-0 tabular-nums">
                    {s.usage[key].toLocaleString('en')} of{' '}
                    {s.limits[key]?.toLocaleString('en') ?? 'unlimited'}
                  </dd>
                </div>
              ))}
            </dl>
            {s.cancelAtPeriodEnd && !ended ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => run({ path: 'resume' })}
              >
                Take the cancellation back
              </Button>
            ) : null}
            {!s.cancelAtPeriodEnd && !ended ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  const text = `Cancel the subscription? Everything works until ${formatDay(s.periodEnd)}. After that this business can only be viewed, and its online store takes no orders. Nothing is deleted.`;
                  if (window.confirm(text)) run({ path: 'cancel' });
                }}
              >
                Cancel the subscription
              </Button>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-6">
          {invoice ? (
            <Card>
              <CardHeader>
                <CardTitle>To pay: {formatMoney(invoice.total, invoice.currency)}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p>
                  Invoice {invoice.number}: {invoice.planName}, one {PER[invoice.interval]}. Due{' '}
                  {formatDay(invoice.dueAt)}.
                </p>
                {s.payment === 'REVIEW' ? (
                  <p className="text-amber-800">
                    We received a payment that we have to check. You do not need to do anything.
                  </p>
                ) : s.onlinePayment ? (
                  <>
                    {s.onlinePayment.isTest ? (
                      <p className="text-amber-800">Test mode: no real money moves.</p>
                    ) : null}
                    <Button
                      disabled={busy || !s.billingDetails}
                      onClick={() => startPayment(invoice.id)}
                    >
                      Pay online
                    </Button>
                    {s.billingDetails ? null : (
                      <p className="text-slate-600">Add your billing details first.</p>
                    )}
                    {s.payment === 'PENDING' ? (
                      <Button
                        className="ml-2"
                        variant="outline"
                        disabled={busy}
                        onClick={() => run({ path: 'payment-check' })}
                      >
                        I have paid
                      </Button>
                    ) : null}
                  </>
                ) : null}
                {s.paymentInstructions ? (
                  <p className="whitespace-pre-line text-slate-600">{s.paymentInstructions}</p>
                ) : null}
                {!s.onlinePayment && !s.paymentInstructions ? (
                  <p>Online payment is not available yet. Contact Zylvexa to pay this invoice.</p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
          {s.payment === 'REVIEW' && !invoice ? (
            <Card>
              <CardContent className="pt-6 text-sm text-amber-800">
                We received a payment that does not belong to an open invoice. We will contact you
                about it.
              </CardContent>
            </Card>
          ) : null}
          <BillingDetails details={s.billingDetails} onSaved={store} />
        </div>
      </div>

      <Plans
        subscription={s}
        disabled={busy}
        onChoose={(choice) => {
          pay.reset();
          setReturned(false);
          run({ path: 'plan', body: choice });
        }}
      />

      <section aria-label="Invoices">
        <h2 className="mb-3 text-lg font-semibold">Invoices</h2>
        {invoices.error ? <ErrorState message={errorMessage(invoices.error)} /> : null}
        <DataTable
          columns={[
            {
              header: 'Number',
              cell: (i) => (
                <Link className="font-medium underline" href={`/subscription/invoices/${i.id}`}>
                  {i.number}
                </Link>
              ),
            },
            { header: 'Date', cell: (i) => formatDay(i.createdAt) },
            { header: 'Plan', cell: (i) => `${i.planName}, one ${PER[i.interval]}` },
            { header: 'Total', right: true, cell: (i) => formatMoney(i.total, i.currency) },
            {
              header: 'Status',
              cell: (i) => (
                <Badge variant={i.status === 'PAID' ? 'success' : 'warning'}>
                  {i.status === 'PAID' ? 'Paid' : 'Open'}
                </Badge>
              ),
            },
          ]}
          rows={invoices.data ?? []}
          rowKey={(i) => i.id}
        />
      </section>
    </div>
  );
}

function explain(s: SubscriptionDto): string {
  const end = formatDay(s.periodEnd);
  switch (s.status) {
    case 'TRIALING':
      return s.cancelAtPeriodEnd
        ? `Your free trial ends on ${end}. After that this business can only be viewed.`
        : `Your free trial runs until ${end}. If you choose a plan now, it starts after the trial.`;
    case 'ACTIVE':
      return s.cancelAtPeriodEnd
        ? `Cancelled. Everything works until ${end}.`
        : `Paid until ${end}. You get the next invoice a week before.`;
    case 'PAST_DUE':
      return `The paid time ended on ${end}. Everything still works until ${formatDay(s.readOnlyFrom)}.`;
    default:
      return 'This business can only be viewed, and its online store takes no orders. Nothing was deleted. Choose a plan and pay to go on.';
  }
}
