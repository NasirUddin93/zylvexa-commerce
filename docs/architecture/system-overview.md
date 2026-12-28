# System overview

Zylvexa is a multi-tenant SaaS commerce platform built as a **modular monolith** (plan §3).

```
            ┌────────────┐   ┌──────────────┐
 browsers → │   Nginx    │ → │ admin (Next) │ ─┐  /api/* rewrite
            │ :80 / :443 │ → │ storefront   │ ─┤  server-side fetch (x-storefront-host)
            └─────┬──────┘   └──────────────┘  │
                  └──────────→ API (NestJS) ←──┘
                                  │   │
                      PostgreSQL ─┘   └─ Redis (cache, rate limits, BullMQ)
                                              │
                                           worker (same codebase, `dist/worker.js`)
                                              │
                                        SMTP (Mailpit locally)
```

| Process    | Entry                    | Responsibility                                                                    |
| ---------- | ------------------------ | --------------------------------------------------------------------------------- |
| API        | `apps/api/src/main.ts`   | HTTP API `/api/v1`, Swagger `/api/docs`, health, metrics                          |
| Worker     | `apps/api/src/worker.ts` | Outbox relay, BullMQ processors (email, alerts, maintenance), dead-letter capture |
| Admin      | `apps/admin`             | Business dashboard (Next.js App Router, TanStack Query)                           |
| Storefront | `apps/storefront`        | Public store per tenant, server-rendered, resolved from the Host header           |

## Request lifecycle (API)

1. `RequestContextMiddleware` assigns/propagates `x-correlation-id` into AsyncLocalStorage.
2. Guards in order: `ThrottlerGuard` (Redis) → `JwtAuthGuard` (signature + live session check) → `TenantAccessGuard` (membership from `x-tenant-id`, permissions, branch scope).
3. `ValidationPipe` (whitelist + forbidNonWhitelisted) → controller → service (transactions via `PrismaService.transaction`).
4. `IdempotencyInterceptor` for routes marked `@Idempotent()`; `ResponseEnvelopeInterceptor` wraps results.
5. `AllExceptionsFilter` produces the standard error envelope with the correlation id.

## Asynchronous work

State changes that need side effects write an **outbox event in the same transaction**
(`OutboxService.publish`). The worker's `OutboxRelayService` claims pending rows with
`FOR UPDATE SKIP LOCKED` and enqueues BullMQ jobs with `jobId = eventId`, so delivery is
at-least-once and enqueueing is idempotent. Processors record a `NotificationLog` row to make the
actual send idempotent. Jobs that exhaust their retries are copied to `dead-letter-queue`.

## Implemented phases

Phases 0–2 of the plan (foundation; auth, tenants, RBAC, branches, audit; catalog and inventory ledger),
Phase 3 purchasing, Phase 4 point of sale, Phase 5 online orders, and Phase 6 online payments, refunds, couriers and returns.
Phase 7 has its [reports](reports.md) and [subscriptions](subscriptions.md). Of Phase 8 the
[browser tests](../deployment/local-development.md#browser-tests), the
[load tests](../deployment/load-testing.md), the [restore drill](../deployment/backup-restore.md), the
[monitoring](../deployment/monitoring.md) and the [incident procedure](../runbooks/incident-response.md) exist.
