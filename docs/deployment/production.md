# Production

1. Provision PostgreSQL 16 (managed, PITR enabled), Redis 7 (AOF, `noeviction`), SMTP provider.
2. Set environment from `.env.example` with production values; secrets come from the host's secret
   store, not files in the repo. The API refuses to start in production with placeholder secrets.
   When `APP_PUBLIC_URL` is https it also needs `COOKIE_SECURE=true` and its own `POSTGRES_PASSWORD`. With
   Docker Compose, emails go to Mailpit until `APP_SMTP_HOST`, `APP_SMTP_PORT`, `SMTP_USER` and `SMTP_PASSWORD` are set.
   For online payments and courier bookings also set `CREDENTIALS_ENCRYPTION_KEY` (keep a copy outside the database backups)
   and `API_PUBLIC_URL`, the address at which payment providers reach the API.
   For subscriptions set `BILLING_SSLCOMMERZ_*` with the platform's own store and `BILLING_SSLCOMMERZ_LIVE=true`, or
   `BILLING_INSTRUCTIONS` with another way to pay. Check the prices in `subscription_plans` first: the ones that
   come with the migration are examples ([how](../architecture/subscriptions.md)). Every existing business gets a
   14-day trial when the migration runs, and becomes read-only after it unless it pays.
3. Build images (`apps/*/Dockerfile`), push to a registry, tag with the git SHA.
4. Take a backup, then run migrations: `docker compose --profile app run --rm migrate`.
5. Start/roll `api` and `worker` (same image, different command), then `admin` and `storefront`.
6. Nginx terminates TLS (certbot), proxies `admin.`, `api.` and storefront hosts; `/api/metrics` is
   blocked externally and scraped from the internal network.
7. Start the monitoring, send a test alert, and have a service elsewhere watch the site ([how](monitoring.md)).
8. After each deploy, watch `/api/health/ready` and the Zylvexa dashboard for 15 minutes.
