# Runbook: payment failure

Payments are Phase 5 and not implemented yet. When they are, this runbook must cover: provider
outage detection, webhook backlog replay (webhooks verified and stored idempotently), reconciling
orders stuck in `PAYMENT_PENDING` against the provider's API, and releasing expired stock
reservations (already automated by the `expire-reservations` maintenance job every 60 s).
