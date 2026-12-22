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
