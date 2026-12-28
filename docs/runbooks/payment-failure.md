# Runbook: payment failure

How it works: [online payments](../architecture/payments.md). Money is recorded only after the provider
confirms it, so **never edit `payments`, `order_payments` or `refunds` by hand**.

**Alerts**: `ProviderUnavailable`, `OnlinePaymentsFailing`, and `ItemsStuck` for `payments`, `unpaid_orders` and
`subscription_payments` ([all alerts](../deployment/monitoring.md#alerts)).

## Shoppers cannot pay

1. Look in the API log for `Online payment failed to start`; it gives the reason.
2. Wrong store ID or password: the business enters it again in Settings → Online payments.
3. Provider down: cash on delivery still works. The business can turn online payment off meanwhile.
4. "The saved password cannot be read": `CREDENTIALS_ENCRYPTION_KEY` is missing or has changed. Restore the old
   key on the API **and** the worker, or have every business enter its password again.

## Money was taken, but the order is unpaid

1. Open the order in the admin and press "Check with SSLCommerz".
2. The worker does the same every 5 minutes. Check that it runs and see [queue failure](queue-failure.md).
3. Lost callbacks need no replay: the provider is asked anyway. If none arrive at all, check
   `API_PUBLIC_URL` and that `/api/v1/webhooks/` is reachable from the internet.

Attempts that have been waiting too long:

```sql
SELECT id, tenant_id, order_id, status, checked_at FROM payments
WHERE status = 'PENDING' AND created_at < now() - interval '2 hours';
```

## An attempt is shown as "Check needed"

The provider received another amount or currency than we asked for. The order is neither confirmed nor
cancelled. Look the payment up at the provider, return the money there, then cancel the order.

## "Refund due"

The order was cancelled or paid twice after the money had arrived. Someone with `orders.refund` sends the
refund from the order page.

## A refund is shown as "Unknown"

The provider gave no clear answer. **Do not refund again.** Find it in the provider's panel (the reference
is the last 30 characters of the refund ID without dashes) and record there whether the money went back.
