# Production

1. Provision PostgreSQL 16 (managed, PITR enabled), Redis 7 (AOF, `noeviction`), SMTP provider.
2. Set environment from `.env.example` with production values; secrets come from the host's secret
   store, not files in the repo. The API refuses to start in production with placeholder secrets.
   For online payments and courier bookings also set `CREDENTIALS_ENCRYPTION_KEY` (keep a copy outside the database backups)
   and `API_PUBLIC_URL`, the address at which payment providers reach the API.
3. Build images (`apps/*/Dockerfile`), push to a registry, tag with the git SHA.
4. Take a backup, then run migrations: `docker compose --profile app run --rm migrate`.
5. Start/roll `api` and `worker` (same image, different command), then `admin` and `storefront`.
6. Nginx terminates TLS (certbot), proxies `admin.`, `api.` and storefront hosts; `/api/metrics` is
   blocked externally and scraped from the internal network.
7. Verify `/api/health/ready`, error rate and queue depth for 15 minutes after the deploy.
