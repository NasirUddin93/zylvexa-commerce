# Runbook: queue failure

**Alerts**: `WorkerDown`, `RedisUnreadable`, `RedisMemoryHigh`, `JobNotRunning`, `JobsFailing`, `DeadLetters`,
`QueueBacklog`, `OutboxStuck` ([all alerts](../deployment/monitoring.md#alerts)).

**Symptoms**: emails not arriving, low-stock alerts missing, `outbox_events` rows stuck in `PENDING`.

1. Check the worker is running and connected: logs for `Outbox relay` and Redis errors. Restarting it is safe:
   unfinished jobs run again, and nothing is done twice.
2. Check Redis: `docker compose exec redis redis-cli -n 0 info memory` (memory, `maxmemory-policy` must be `noeviction`).
3. Stuck outbox: `SELECT type, status, attempts, last_error FROM outbox_events WHERE status <> 'PUBLISHED' ORDER BY created_at LIMIT 50;`
   The relay retries automatically; fix the root cause (e.g. Redis down) and it drains.
4. Jobs that were given up: fix the cause, then send them again. Emails that did arrive are not sent twice.

   ```bash
   docker compose exec worker node dist/dead-letters.js list
   docker compose exec worker node dist/dead-letters.js retry all   # or one id; "discard <id>" gives it up for good
   ```

   Do not send links again that are days old: people who still needed one have asked for a new one.

5. SMTP errors: check provider status and credentials; jobs retry with exponential backoff (5 attempts).
6. Redis lost its data: emails that were in the queue must be [put there again](../deployment/backup-restore.md#redis).
