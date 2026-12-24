# Online payments and refunds

Shoppers can pay an online order on the payment page of a provider. The first provider is
**SSLCommerz**. The money goes straight to the **business's own merchant account**; the platform never
holds it, and card details never reach our servers ([ADR 0008](../decisions/0008-online-payments.md)).

| Endpoint (`/api/v1`)                         | Access                                          |
| -------------------------------------------- | ----------------------------------------------- |
| `GET`, `PUT /payment-account`                | `tenant.manage`                                 |
| `POST /storefront/orders/:id/pay`            | Customer: opens the payment page                |
| `POST /storefront/orders/:id/payment-check`  | Customer: asks the provider about the own order |
| `POST /orders/:id/payment-check`             | `orders.manage`                                 |
| `POST /orders/:id/refunds`                   | `orders.read` + `orders.refund`, idempotent     |
| `POST /orders/:id/refunds/:refundId/resolve` | `orders.read` + `orders.refund`, idempotent     |
| `POST /webhooks/payments/sslcommerz`         | Public, signature checked                       |

## Tables

| Table              | Holds                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `payment_accounts` | the merchant account of a business; the password is encrypted (AES-256-GCM)                |
| `payments`         | attempts to pay, with the answer of the provider                                           |
| `order_payments`   | money received, cash or online; append-only, at most one row per attempt                   |
| `refunds`          | money going back, always tied to one `order_payments` row                                  |
| `webhook_events`   | verified messages of the provider, one row per distinct message, without card or bank data |

## Paying

```
PENDING → SUCCEEDED   the money has arrived
        → REVIEW      the provider received another amount or currency; staff decide
        → FAILED      the shopper can try again
        → EXPIRED     the order was cancelled first
```

1. Checkout reserves the stock and gives the shopper 60 minutes to pay (`paymentDueAt`).
2. `POST …/pay` saves the attempt, then asks the provider for a payment page. An order has at most one
   open page, so pressing "Pay now" twice leads to the same one.
3. The shopper's return, a callback, the "Check with SSLCommerz" button and the worker all do the same thing:
   ask the provider about the attempt (`findPayment`) and write the answer under the row lock of the
   order. **Nothing that a browser or a callback claims is ever believed.**
4. A paid order confirms itself. If the provider calls the payment risky, it waits for staff.

Duplicate, late, simultaneous or reordered messages are harmless: the attempt is read again under the
lock, and one that has succeeded is never applied again. Unique keys on `order_payments` and
`webhook_events` back this up.

Money that arrives for an attempt that is no longer open is still recorded. If the order was cancelled
or paid twice, the admin shows "Refund due". **Refunds are never sent automatically.**

An unpaid order cannot be confirmed, and customers cannot cancel an order they have paid for.

## What the worker does

`PaymentReconcilerService` runs every minute on `payments-queue`, because callbacks can be late or lost.

| Job           | Rule                                                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unpaid orders | 15 minutes after `paymentDueAt` it asks the provider one last time, then cancels and releases the stock. Without an answer the order waits, for a day at most |
| Attempts      | open ones every 5 minutes; failed and expired ones hourly for a day                                                                                           |
| Refunds       | pending ones hourly                                                                                                                                           |

Orders with an attempt in `REVIEW` are left to staff.

## Refunds

- A refund belongs to one payment. Pending refunds count as money that is gone, so all refunds together
  can never exceed the payment.
- `PROVIDER` sends the money back through SSLCommerz. `MANUAL` records money that staff returned another
  way, such as cash.
- The refund is saved **before** it is requested. If the answer is lost, it stays `PENDING` and is shown
  as "Unknown" (`needsCheck`). It is never sent again by itself: staff look it up at the provider and record the
  result with `resolve`.
- `paymentStatus` becomes `PARTIALLY_REFUNDED` or `REFUNDED` once the money has gone back. Returning only
  the extra money of an order that was paid twice leaves it `PAID`.
- A refund never changes stock. Goods come back through a [return](shipping-returns.md#returns), which can be linked to the refund.

## Setting it up

1. Set `CREDENTIALS_ENCRYPTION_KEY` and `API_PUBLIC_URL` for the API and the worker. Without the key no
   business can turn on online payment. In development a key is made from `JWT_ACCESS_SECRET`.
2. The business enters its store ID and password in **Settings → Online payments**. When online payment is on,
   the API asks the provider about them first. If they are wrong or nobody answers, nothing is saved.
   The password is never shown again.
3. In test mode everything runs in the provider's sandbox and no real money moves.
4. Callbacks need an `API_PUBLIC_URL` that the internet can reach. Without one, payments are still found
   when the shopper returns or when the worker asks.

To try it without an SSLCommerz account, use the fake provider: see
[local development](../deployment/local-development.md#online-payments-without-an-account).

**Not verified yet:** the adapter follows the public SSLCommerz documentation and is tested against a
fake one. Make a payment and a refund with a real sandbox account before going live. SSLCommerz may
accept refund requests only from IP addresses registered with it.

## Another provider

Implement `PaymentProviderAdapter` in `modules/payments/providers`, add it to the `PaymentProvider`
enum and choose the adapter by `payments.provider`. The rules above do not change.
