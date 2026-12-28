# Security checklist

Before each release:

- [ ] `pnpm audit --prod` has no unresolved high/critical issues (CI fails on them)
- [ ] New tenant-owned tables have `tenant_id`, `@@unique([tenantId, id])`, composite FKs
- [ ] New routes have `@RequirePermissions` (or are deliberately `@Public`) and DTO validation
- [ ] Changing routes that must work after a subscription has ended have `@WorksWithoutSubscription()`; new
      limited things call `EntitlementsService.assertRoom` in the transaction that adds them
- [ ] New stock-changing code goes through `StockLedgerService` and is idempotent
- [ ] Side effects use the outbox, not direct calls inside transactions
- [ ] No secrets, tokens or personal data in logs, outbox payloads or error messages
- [ ] Cross-tenant and permission e2e tests added for new endpoints. `test/security.e2e-spec.ts` lists the
      public routes and the ids it tries; add to its lists on purpose, not just to make it pass
- [ ] Production env: strong `JWT_ACCESS_SECRET`, `COOKIE_SECURE=true`, `TRUST_PROXY` set, `SWAGGER_ENABLED=false`, exact `CORS_ORIGINS`
- [ ] The storefront is reachable only through Nginx, which adds the visitor to `X-Forwarded-For`. The
      storefront passes it on, and the API counts rate limits per visitor with it
- [ ] `CREDENTIALS_ENCRYPTION_KEY` is set, the same on API and worker, and backed up apart from the database
- [ ] TLS on Nginx, `/api/metrics` not reachable from the internet, and neither are the ports of the worker's metrics,
      Prometheus, Alertmanager and Grafana
- [ ] A [test alert](../deployment/monitoring.md#test-the-alerts) arrived, and `GRAFANA_PASSWORD` is set
- [ ] Encrypted backups are made every night and copied to another place, and `restore-drill.sh` passed this month
      ([how](../deployment/backup-restore.md))
