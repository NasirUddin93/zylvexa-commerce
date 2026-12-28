# Zylvexa Commerce

Multi-tenant SaaS commerce and business management platform: one account can run several
businesses, each with branches, warehouses, staff roles, a product catalog, a stock ledger and its
own online store.

> Status: **Phases 0–7 of [`plan.md`](plan.md) are implemented**: foundation; authentication, tenants,
> RBAC, branches, audit; catalog and inventory; purchasing; point of sale; online orders with customer
> accounts, cart, checkout and order tracking ([rules](docs/architecture/online-orders.md)); online
> payments and refunds with SSLCommerz ([rules](docs/architecture/payments.md)); delivery zones, courier
> bookings with Steadfast, and returns ([rules](docs/architecture/shipping-returns.md)); sales, profit,
> payment and stock reports ([rules](docs/architecture/reports.md)); plans, trials, invoices and limits for the
> businesses themselves ([rules](docs/architecture/subscriptions.md)).
>
> SSLCommerz and Steadfast are only tested against local stand-ins so far.
>
> Not built yet: guest checkout, and of Phase 8 a rollback drill and the deployment
> itself. The [browser tests](docs/deployment/local-development.md#browser-tests),
> [load tests](docs/deployment/load-testing.md), [restore drill](docs/deployment/backup-restore.md),
> [monitoring](docs/deployment/monitoring.md) and [incident procedure](docs/runbooks/incident-response.md) exist.

**বাংলায় সম্পূর্ণ গাইড** (architecture, setup, database, run, ব্যবহার, API): [docs/guide-bn.md](docs/guide-bn.md)

## Stack

| Layer        | Technology                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------- |
| Monorepo     | pnpm workspaces, TypeScript 5.9, ESLint 9, Prettier                                                     |
| API + worker | NestJS 11, Prisma 6, PostgreSQL 16, Redis 7, BullMQ, pino, Prometheus metrics, Swagger                  |
| Admin        | Next.js 15 (App Router), React 19, TanStack Query, React Hook Form + Zod, Zustand, Tailwind 4, Recharts |
| Storefront   | Next.js 15 server components, per-tenant host resolution, SEO metadata + JSON-LD                        |
| Infra        | Docker Compose, Nginx, Mailpit, Prometheus/Grafana, GitHub Actions                                      |

## Layout

```
apps/
  api/          NestJS API (src/main.ts) and worker (src/worker.ts), Prisma schema + migrations, tests
  admin/        business dashboard          (port 3100)
  storefront/   public store per tenant      (port 3200)
packages/
  contracts/    shared API types, permission keys, error codes
  shared-utils/ money (BigInt decimals), pagination, slugs
  ui/           shared React components
  eslint-config/, typescript-config/
e2e/            browser tests of the whole system (Playwright)
infrastructure/ nginx, monitoring, postgres init, backup/restore scripts
docs/           architecture, database, API, security, deployment, runbooks, ADRs
```

## Quick start

Requirements: Node ≥ 20.11 (22 recommended), pnpm 10, Docker.

```bash
pnpm install
cp .env.example .env
pnpm infra:up            # postgres :5433, redis :6380, mailpit :8025
pnpm build:packages
pnpm db:deploy
pnpm db:seed             # optional demo business
```

Then, each in its own terminal:

```bash
pnpm dev:api             # http://localhost:4000/api/docs
pnpm dev:worker          # emails, alerts, maintenance jobs
pnpm dev:admin           # http://localhost:3100
pnpm dev:storefront      # http://demo-shop.localhost:3200
```

Seeded login: `demo-owner@zylvexa.test` / `DemoOwner#2026` (development only). Emails such as
verification and invitations appear in Mailpit at http://localhost:8025.

## Tests and checks

```bash
pnpm lint && pnpm typecheck
pnpm test                # unit tests
pnpm test:e2e            # API e2e against database zylvexa_test (auth, tenancy, RBAC, inventory concurrency, purchasing, POS, storefront, online orders, payments and refunds, subscriptions, worker, paging)
pnpm test:browser        # the workflows of the plan in Chrome, against production builds (needs `pnpm infra:up`)
pnpm test:load           # sign-ins, product pages, checkouts and tills under load (needs `pnpm infra:up`)
```

## Containers

```bash
docker compose --profile app up --build        # migrate + api + worker + admin + storefront + nginx (:8088)
docker compose --profile monitoring up -d      # prometheus :9090, alertmanager :9093, grafana :3300
```

See [`docs/deployment/local-development.md`](docs/deployment/local-development.md) and
[`docs/deployment/production.md`](docs/deployment/production.md).
