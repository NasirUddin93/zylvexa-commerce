# Subscriptions

What a business pays the platform for, and what it may use. The `subscriptions` module owns the plans, the
subscription of each business, its invoices and the payments for them.

## Plans

| Plan     | Per month | Per year | Active branches | Users     | Products  | Own domains |
| -------- | --------- | -------- | --------------- | --------- | --------- | ----------- |
| Starter  | 990 BDT   | 9,900    | 1               | 3         | 200       | 0           |
| Growth   | 2,490 BDT | 24,900   | 3               | 10        | 2,000     | 1           |
| Business | 5,990 BDT | 59,900   | unlimited       | unlimited | unlimited | unlimited   |

They are rows in `subscription_plans`, so prices and limits change without a release:

```sql
UPDATE subscription_plans SET monthly_price = 1190, yearly_price = 11900 WHERE code = 'STARTER';
```

New invoices use the new price. Open and paid ones keep theirs. New limits count at once, for everybody on the
plan; nobody loses what they already have, but they cannot add more.

## Status

Nothing stores the status. `subscription-state.ts` works it out from the dates, so it is right even when the
worker is down.

| Status      | When                                                | Works             |
| ----------- | --------------------------------------------------- | ----------------- |
| `TRIALING`  | the first 14 days, on the Business plan             | everything        |
| `ACTIVE`    | until the end of the paid period, also if cancelled | everything        |
| `PAST_DUE`  | 7 days of grace after a paid period                 | everything        |
| `SUSPENDED` | after the grace period, or after an unpaid trial    | viewing, renewing |
| `CANCELLED` | after the period in which the owner cancelled       | viewing, renewing |

A business that has ended is **read-only**: `TenantAccessGuard` answers every changing request with 402
`SUBSCRIPTION_INACTIVE`, and the online store takes no orders. Nothing is deleted. Routes marked
`@WorksWithoutSubscription()` still work: the subscription itself, closing a session at the till, and what makes
the business smaller, so that a cheaper plan fits (archiving products, deactivating branches, suspending members,
withdrawing invitations, removing domains).

## Limits

`EntitlementsService.assertRoom(tx, tenantId, limit)` locks the subscription, counts, and answers 403
`PLAN_LIMIT_REACHED` when there is no room. Call it inside the transaction that adds the row, so requests at the
same time cannot pass the limit together. Open invitations count as users; archived products and inactive
branches do not count.

When a smaller plan is chosen, its limits count from then on: the lowest of the current plan, the one planned for
the renewal and the one on the open invoice. A plan cannot be chosen while the business has more than it allows.

## Changing the plan

| Change                                      | Happens                                                         |
| ------------------------------------------- | --------------------------------------------------------------- |
| First plan, or a new start after the end    | when the invoice is paid; during a trial, after the trial       |
| Larger plan, or from monthly to yearly      | at once when paid: a full new period, less the unused paid days |
| Smaller plan, or from yearly to monthly     | at the renewal                                                  |
| More unused money than the new period costs | at the renewal                                                  |

The server decides which one applies; the admin only shows its `offers`. An upgrade starts a new period on the day
it is paid, so trial days that were still left are gone.

## Invoices

- A renewal invoice is made 7 days before the end of the period. Paying it late does not add days: the late days
  belong to the new period. After the read-only mode has started, the new period begins on the day of payment.
- An invoice for a new plan is open for 7 days, one for an upgrade for 1 day. After that it is void.
- A business has at most one open invoice. Another choice replaces it.
- The billing details are copied to the invoice when it is paid. No VAT is calculated.

## Payments

Businesses pay with SSLCommerz on the **platform's own** store (`BILLING_SSLCOMMERZ_*`), not on the account with
which they are paid by their customers. The rules are those of [online payments](payments.md): a message or a
returning browser proves nothing, the provider is asked, and the answer is applied once under a lock. The worker
asks about open attempts every five minutes.

Money that fits no open invoice, or has the wrong amount, is kept as `REVIEW` and changes nothing. A person has to
send it back or record it.

There is no web page for the platform's own staff. On the server:

```bash
node dist/billing.js open                            # invoices that are not paid
node dist/billing.js review                          # payments that need a person
node dist/billing.js pay SUB-000123 "bank ref 9876"  # money that came another way
```

`BILLING_INSTRUCTIONS` is shown next to open invoices, for example the bank account to pay to.

## Emails

The worker looks every minute and writes to the owners: 3 days before a trial ends, with a renewal invoice, when a
payment is late, when the business becomes read-only, and when a payment has arrived.

## Endpoints

All need `subscription.manage`. Of the built-in roles only Owner has it.

| Endpoint (`/api/v1`)                      | Does                                               |
| ----------------------------------------- | -------------------------------------------------- |
| `GET /subscription`                       | status, usage, limits, open invoice, plans, offers |
| `POST /subscription/plan`                 | chooses a plan                                     |
| `POST /subscription/cancel`, `/resume`    | ends it with the period, or takes that back        |
| `PUT /subscription/billing-details`       | who the invoices are for                           |
| `GET /subscription/invoices`, `/:id`      | invoices                                           |
| `POST /subscription/invoices/:id/pay`     | opens the payment page                             |
| `POST /subscription/payment-check`        | asks the provider now                              |
| `POST /webhooks/subscriptions/sslcommerz` | public; messages from the provider                 |

Every member sees the status, without prices, in `GET /auth/me`.

## Known limits

- Every new business gets a trial, so an account can start another one by making another business.
- Money is not taken automatically. The owner pays each invoice.
- Refunds are made in the SSLCommerz panel and are not recorded here.
