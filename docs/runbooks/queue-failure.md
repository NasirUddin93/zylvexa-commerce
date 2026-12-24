# Runbook: queue failure

**Symptoms**: emails not arriving, low-stock alerts missing, `outbox_events` rows stuck in `PENDING`.

1. Check the worker is running and connected: logs for `Outbox relay` and Redis errors.
2. Check Redis: `docker compose exec redis redis-cli -n 0 info memory` (memory, `maxmemory-policy` must be `noeviction`).
3. Stuck outbox: `SELECT type, status, attempts, last_error FROM outbox_events WHERE status <> 'PUBLISHED' ORDER BY created_at LIMIT 50;`
   The relay retries automatically; fix the root cause (e.g. Redis down) and it drains.
4. Failed jobs: inspect `dead-letter-queue` (job data contains the original queue, name, data and
   error). After fixing the cause, re-add the job to its original queue; processors are idempotent
   via `notification_logs`, so replaying is safe.
5. SMTP errors: check provider status and credentials; jobs retry with exponential backoff (5 attempts).
6. Redis lost its data: emails that were in the queue must be [put there again](../deployment/backup-restore.md#redis).
