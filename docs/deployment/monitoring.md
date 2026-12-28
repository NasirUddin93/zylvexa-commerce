# Monitoring and alerts

```bash
docker compose --profile app --profile monitoring up -d
```

| Part                              | What it does                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ |
| API, `/api/metrics`               | Requests, errors, response times, failed logins, requests to payment providers and couriers            |
| Worker, port 9464 `/metrics`      | Jobs, queues, outbox, Redis, PostgreSQL, stuck payments and orders, the last backup                    |
| Prometheus, http://localhost:9090 | Collects both every 15 seconds and checks the [rules](../../infrastructure/monitoring/alert-rules.yml) |
| Alertmanager, :9093               | Sends alerts by email; silence one here during planned work                                            |
| Grafana, :3300                    | The dashboard "Zylvexa"                                                                                |

All five are reachable from the server itself only. From your computer: `ssh -L 3300:localhost:3300 <server>`. The
numbers are totals over all businesses and contain no names, ids or email addresses. Keep it that way: no tenant,
order or user in a metric label. To find the business behind a number, use the logs or the database.

## Settings

| `.env`             | Meaning                                                                             |
| ------------------ | ----------------------------------------------------------------------------------- |
| `ALERT_EMAIL`      | Who gets the alerts. Not set: they go to Mailpit, where nobody sees them            |
| `ALERT_SMTP_TLS`   | `true` with a real SMTP server. The server itself is the application's `APP_SMTP_*` |
| `GRAFANA_PASSWORD` | Used at the first start only                                                        |

**Nobody reports that the whole server is down**, because the monitoring runs on it, and it cannot send email when the
SMTP server fails. So let a service elsewhere (such as UptimeRobot or Better Stack) request
`https://api.<domain>/api/health/ready` every minute and alert you by phone when the answer is not 200.

## Test the alerts

After setting up and after changing SMTP settings:

```bash
docker compose exec alertmanager amtool alert add TestAlert severity=warning --alertmanager.url=http://localhost:9093
```

The email must arrive within a minute. The rules have [tests](../../infrastructure/monitoring/alert-rules.test.yml),
whose first line is the command to run them.

## Alerts

Critical: customers notice it or data is at risk, so act now, also at night. It is repeated every hour. Warning: look
at it the same working day. It is repeated every 12 hours.

| Alert                                                                        | Critical | Meaning                                                               | What to do                                                                                         |
| ---------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `ApiDown`                                                                    | yes      | No answer for 2 minutes                                               | [Incident](../runbooks/incident-response.md#the-api-is-down-or-gives-errors)                       |
| `HighErrorRate`                                                              | yes      | More than 2 % of the requests fail                                    | [Incident](../runbooks/incident-response.md#the-api-is-down-or-gives-errors)                       |
| `WorkerDown`                                                                 | yes      | No emails, payment checks and stock releases                          | [Queue failure](../runbooks/queue-failure.md)                                                      |
| `DatabaseUnreadable`                                                         | yes      | The worker gets no answer from PostgreSQL                             | [Incident](../runbooks/incident-response.md#the-database-does-not-answer)                          |
| `RedisUnreadable`                                                            | yes      | The worker gets no answer from Redis                                  | [Queue failure](../runbooks/queue-failure.md)                                                      |
| `BackupMissing`                                                              | yes      | No backup by `backup-db.sh` for 26 hours                              | Run it by hand and read its error. With a managed database, remove the rule and use the provider's |
| `SlowApi`                                                                    |          | One in 20 requests takes over a second                                | [Incident](../runbooks/incident-response.md#the-api-is-slow)                                       |
| `LoginAttack`                                                                |          | More than 100 failed logins in 5 minutes                              | [Incident](../runbooks/incident-response.md#somebody-may-have-broken-in)                           |
| `DatabaseConnectionsHigh`, `DatabaseBlocked`                                 |          | Too many connections, or queries that wait for each other             | [Incident](../runbooks/incident-response.md#the-api-is-slow)                                       |
| `RedisMemoryHigh`                                                            |          | Only with a memory limit: Redis is 80 % full                          | [Queue failure](../runbooks/queue-failure.md)                                                      |
| `BusinessNumbersOld`                                                         |          | A slow question to the database fails                                 | Look for `Could not read business` in the log of the worker                                        |
| `JobNotRunning`, `JobsFailing`, `DeadLetters`, `QueueBacklog`, `OutboxStuck` |          | Background work fails or waits                                        | [Queue failure](../runbooks/queue-failure.md)                                                      |
| `ProviderUnavailable`, `OnlinePaymentsFailing`                               |          | SSLCommerz or Steadfast does not answer, or 80 % of the payments fail | [Payment failure](../runbooks/payment-failure.md)                                                  |
| `ItemsStuck`                                                                 |          | See below                                                             | See below                                                                                          |

### Stuck items

`business_items_stuck` counts what should have moved on by itself or waits for a person:

| `what`                                                                                                     | Counts                                                               | Alert       | What to do                                                                        |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------- |
| `outbox`                                                                                                   | Events that have waited over 5 minutes for a queue                   | any         | [Queue failure](../runbooks/queue-failure.md)                                     |
| `reservations`                                                                                             | Expired, but the stock is still held                                 | any         | [Queue failure](../runbooks/queue-failure.md): `expire-reservations` does not run |
| `unpaid_orders`                                                                                            | Online orders not cancelled 45 minutes after the payment was due     | any         | [Payment failure](../runbooks/payment-failure.md)                                 |
| `subscription_payments`                                                                                    | Payments to the platform that do not fit, or are open for over a day | any         | Yours to solve: compare the payment with the invoice at SSLCommerz                |
| `payments`                                                                                                 | Attempts that are open for over 2 hours                              | more than 5 | [Payment failure](../runbooks/payment-failure.md)                                 |
| `shipments`                                                                                                | Bookings the courier has not confirmed for an hour                   | more than 5 | Look for `Steadfast` in the log of the worker                                     |
| `payments_to_review`, `refunds_unknown`, `shipments_refused` (last day), `orders_processing` (over 3 days) | Work for the staff of the business                                   | none        | Shown on the dashboard. When many rise at once, look for a fault of ours          |

## Not included

- Slow queries by name (`pg_stat_statements`), and disk space of the server. A full disk stops PostgreSQL, so have the
  hosting provider alert on it.
- Collected logs and traces. Every log line has the request id, tenant and user:
  `docker compose logs api | grep <request id>`. The request id is in every error message.
