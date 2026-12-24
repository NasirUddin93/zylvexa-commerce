# Local development

Requirements: Node ≥ 20.11 (22 recommended), pnpm 10, Docker.

```bash
pnpm install
cp .env.example .env          # dev values; edit if your ports differ
pnpm infra:up                 # postgres :5433, redis :6380, mailpit :8025
pnpm build:packages
pnpm db:deploy                # or pnpm db:migrate while changing the schema
pnpm db:seed                  # optional demo data
pnpm dev:api                  # http://localhost:4000/api/docs
pnpm dev:worker               # outbox relay + queues
pnpm dev:admin                # http://localhost:3100
pnpm dev:storefront           # http://<tenant-slug>.localhost:3200
```

- Mailpit UI (verification/reset/invitation emails): http://localhost:8025
- With the seed: log in as `demo-owner@zylvexa.test` / `DemoOwner#2026`, store at http://demo-shop.localhost:3200
- Tests: `pnpm test` (unit), `pnpm test:e2e` (uses database `zylvexa_test` and Redis db 1)
- Full stack in containers: `docker compose --profile app up --build`, then
  http://admin.localhost:8088 and http://demo-shop.localhost:8088
- Monitoring: `docker compose --profile monitoring up -d` → Prometheus :9090, Grafana :3300

## Online payments without an account

A fake SSLCommerz runs on your computer. No real money moves.

1. In `.env` set `SSLCOMMERZ_SANDBOX_URL=http://localhost:4599` and a `CREDENTIALS_ENCRYPTION_KEY`
   (`openssl rand -base64 32`), then restart the API and the worker.
2. Start it: `pnpm --filter @zylvexa/api dev:fake-payments`
3. In the admin, open Settings → Online payments. Enter store `teststore`, password `testpass`, leave
   the mode on Test and tick "Customers can pay online".
4. Order something in the store and choose "Pay online".

It forgets everything when it stops, so pay before you restart it.

To pay for a subscription with it, also set `BILLING_SSLCOMMERZ_STORE_ID=teststore` and
`BILLING_SSLCOMMERZ_PASSWORD=testpass` in `.env`. The demo shop starts with a 14-day trial. When it has ended, choose
a plan under Subscription, or give yourself more time:

```sql
UPDATE tenant_subscriptions SET period_end = now() + interval '1 year';
```

## A courier without an account

A fake Steadfast runs on your computer. No real parcel is sent. **Without the first step, bookings go to
the real Steadfast.**

1. In `.env` set `STEADFAST_API_URL=http://localhost:4600` and a `CREDENTIALS_ENCRYPTION_KEY`, then
   restart the API and the worker.
2. Start it: `pnpm --filter @zylvexa/api dev:fake-courier`
3. In the admin, open Settings → Courier. Enter API key `testkey`, secret key `testsecret` and tick
   "Book parcels at Steadfast".
4. Move an order to "Ready to ship" and book the parcel.
5. Open http://localhost:4600, choose what the courier reports, then press "Check now" in the order.
