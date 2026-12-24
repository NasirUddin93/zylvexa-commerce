'use client';

import {
  BILLING_INTERVALS,
  type BillingInterval,
  PLAN_LIMITS,
  type PlanOfferDto,
  type SubscriptionDto,
  type SubscriptionPlanDto,
} from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@zylvexa/ui';
import { useState } from 'react';
import { formatDay, LIMITS, limitText, PER } from './shared';

export interface PlanChoice {
  planCode: string;
  interval: BillingInterval;
}

export function Plans({
  subscription: s,
  disabled,
  onChoose,
}: {
  subscription: SubscriptionDto;
  disabled: boolean;
  onChoose: (choice: PlanChoice) => void;
}) {
  const [interval, setInterval] = useState<BillingInterval>(s.interval);
  const money = (amount: string) => formatMoney(amount, s.currency);
  // Choosing the running plan again takes a planned change, a cancellation or an upgrade back.
  const canKeep = !!s.next || s.cancelAtPeriodEnd || s.openInvoice?.kind === 'UPGRADE';

  const isOpen = (plan: SubscriptionPlanDto) =>
    s.openInvoice?.planName === plan.name && s.openInvoice.interval === interval;
  const label = (plan: SubscriptionPlanDto, offer: PlanOfferDto) => {
    if (offer.change === 'KEEP') return canKeep ? 'Keep this plan' : 'Your plan';
    if (isOpen(plan)) return 'Waiting for payment';
    if (s.next?.planName === plan.name && s.next.interval === interval) return 'Planned';
    if (offer.change === 'AT_RENEWAL') return `Change on ${formatDay(s.periodEnd)}`;
    return offer.change === 'UPGRADE' ? 'Upgrade now' : 'Choose';
  };
  const isChosen = (plan: SubscriptionPlanDto, offer: PlanOfferDto) =>
    offer.change === 'KEEP'
      ? !canKeep
      : isOpen(plan) || (s.next?.planName === plan.name && s.next.interval === interval);

  return (
    <section aria-label="Plans">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-lg font-semibold">Plans</h2>
        {BILLING_INTERVALS.map((i) => (
          <Button
            key={i}
            size="sm"
            variant={i === interval ? 'default' : 'outline'}
            aria-pressed={i === interval}
            onClick={() => setInterval(i)}
          >
            {i === 'MONTH' ? 'Monthly' : 'Yearly'}
          </Button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {s.plans.map((plan) => {
          const offer = plan.offers.find((o) => o.interval === interval)!;
          const blocked = plan.exceeded.length > 0 && offer.change !== 'KEEP';
          return (
            <Card key={plan.code} className="flex flex-col">
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2">
                  {plan.name}
                  {plan.code === s.planCode ? (
                    <Badge>{s.status === 'TRIALING' ? 'Your trial' : 'Current'}</Badge>
                  ) : null}
                </CardTitle>
                <p className="text-xl font-semibold tabular-nums">
                  {money(offer.price)}
                  <span className="text-sm font-normal text-slate-500"> / {PER[interval]}</span>
                </p>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4 text-sm">
                <ul className="flex-1 space-y-1">
                  {PLAN_LIMITS.map((key) => (
                    <li key={key}>{limitText(plan.limits, key)}</li>
                  ))}
                </ul>
                {offer.change === 'UPGRADE' ? (
                  <p className="text-slate-600">
                    {money(offer.total)} now: {money(offer.credit)} is left of what you paid. A new{' '}
                    {PER[interval]} starts when you pay.
                  </p>
                ) : null}
                {blocked ? (
                  <p className="text-amber-800">
                    You have more {plan.exceeded.map((k) => LIMITS[k].many).join(', ')} than this
                    plan allows.
                  </p>
                ) : null}
                <Button
                  variant={offer.change === 'UPGRADE' ? 'default' : 'outline'}
                  disabled={disabled || blocked || isChosen(plan, offer)}
                  onClick={() => onChoose({ planCode: plan.code, interval })}
                >
                  {label(plan, offer)}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
