# Incident response

For everything that stops customers from working or puts their data at risk. The alerts are explained in
[monitoring](../deployment/monitoring.md#alerts).

Fill in and print, because this page may be down as well:

| Who or what                                            | Name, phone or address |
| ------------------------------------------------------ | ---------------------- |
| On call, and who replaces them                         |                        |
| May decide about lost data and speak to customers      |                        |
| Server, database and domain provider, account and help |                        |
| SSLCommerz and Steadfast help                          |                        |
| Where the `.env` values and the backup key are kept    |                        |

## How bad is it?

| Level | Examples                                                                               | Start    | Tell the businesses        |
| ----- | -------------------------------------------------------------------------------------- | -------- | -------------------------- |
| 1     | Nobody can sell or order; data is lost, or seen by another business; somebody broke in | at once  | within 30 minutes          |
| 2     | One part fails for many: online payment, emails, reports; or everything is very slow   | 30 min   | if it lasts over an hour   |
| 3     | One business is affected, or there is another way to do it                             | same day | only the affected business |

In doubt, take the worse level. **Data that another business could see is always level 1**, even if it is one row.

## What to do

1. **One person leads** and writes down the time, what was seen and what was done. With two people, one repairs and
   the other informs.
2. **Look**: which alert, since when, who is affected? Open the Zylvexa dashboard, then:

   ```bash
   docker compose --profile app ps
   curl -s https://api.<domain>/api/health/ready
   docker compose logs --since 15m api worker | grep -E '"level":(50|60)'
   ```

3. **Was something changed?** A deployment, a setting, a migration. If it began with one, go
   [back](../deployment/rollback.md) first and search for the cause later.
4. **Stop the damage** before you repair. Wrong or leaking data: `docker compose stop api worker`. A closed shop is
   better than wrong stock or money.
5. **Keep the evidence** before you restart anything: `docker compose logs --since 24h > incident.log`. It contains
   customer data, so store it like a backup.
6. **Repair** with the sections below. Change one thing at a time.
7. **Check**: `/api/health/ready` is 200, no alert is left, and a test order and a sale at the counter work. Watch for
   30 minutes before you call it over.
8. **Tell** the businesses that it is over, and what they have to check.

Never, however urgent it is: change stock, payments or refunds with SQL, delete the Redis volume, restore over the live
database, or run `docker compose down -v`, which deletes all data.

## The API is down or gives errors

1. `docker compose --profile app ps`: restarting again and again? `docker compose logs --tail 50 api` gives the reason,
   often a setting that is missing or wrong after a deployment.
2. `/api/health/ready` names what does not answer: [the database](#the-database-does-not-answer) or
   [Redis](queue-failure.md).
3. One route only: "Slowest routes" and the log show which. If it is new, go [back](../deployment/rollback.md).
4. Out of memory (`docker inspect --format '{{.State.OOMKilled}}' <container>`): restart it, and note how fast "Memory"
   on the dashboard grew.
5. The API is fine, but nobody reaches it: Nginx, the TLS certificate, the domain or the server provider.

## The database does not answer

1. `docker compose ps postgres`, then `docker compose logs --tail 50 postgres`.
2. Disk full (`df -h`): make room outside the database, for example old images with `docker image prune`. Never delete
   files of PostgreSQL. Then `docker compose restart postgres`.
3. Too many connections, or it hangs: see [slow](#the-api-is-slow).
4. The data is damaged or gone: [database recovery](database-recovery.md). Only then, because it loses the sales since the
   last backup.

## The API is slow

1. "Slowest routes" on the dashboard: one route or all of them?
2. Queries that run or wait:

   ```sql
   SELECT pid, now() - xact_start AS since, state, wait_event_type, pg_blocking_pids(pid) AS waits_for, left(query, 100)
   FROM pg_stat_activity WHERE datname = current_database() AND xact_start IS NOT NULL ORDER BY xact_start;
   ```

   `SELECT pg_cancel_backend(<pid>)` stops the one that the others wait for. Its changes are undone, not half done.
   Do not cancel a migration without knowing what it does.

3. All routes: more visitors than usual ("Requests per second"), or the server is out of CPU or memory (`docker stats`).

## Somebody may have broken in

1. Level 1. Keep the log first (step 5 above), and do not talk to the attacker.
2. **One account**: the owner suspends the employee in the admin, which closes the business to them at once. The employee
   then chooses a new password with "Forgot password", which ends all their sessions. The audit log shows what the
   account did.
3. **Many failed logins**: accounts lock after 5 attempts and every address is limited. Block the addresses in the
   firewall of the server if it goes on.
4. **The server or the `.env`**: treat every secret as known. Stop the API, set up a new server, and replace all of them:

   | Secret                              | What happens when you replace it                                                                  |
   | ----------------------------------- | ------------------------------------------------------------------------------------------------- |
   | `JWT_ACCESS_SECRET`                 | Everybody gets a new access token by themselves                                                   |
   | The sessions (SQL below)            | Everybody signs in again                                                                          |
   | `CREDENTIALS_ENCRYPTION_KEY`        | Every business enters its payment and courier keys again, and must get new ones from the provider |
   | `POSTGRES_PASSWORD`                 | Also change it in PostgreSQL: `ALTER ROLE zylvexa PASSWORD '...'`                                 |
   | `BILLING_SSLCOMMERZ_PASSWORD`, SMTP | Get new ones from the provider                                                                    |

   ```sql
   UPDATE sessions SET revoked_at = now(), revoke_reason = 'incident' WHERE revoked_at IS NULL;
   DELETE FROM customer_sessions;
   ```

5. **Personal data was seen or taken**: tell the affected businesses what, whose and when, as soon as it is certain. They
   have duties towards their customers. Ask a lawyer whether an authority must be told.

## A payment provider or courier fails

[Payment failure](payment-failure.md). Cash on delivery goes on working. For a courier, staff can write the parcel down by
hand in the order.

## What to tell the businesses

Only what is certain, without guessing the cause or a time. By email from your own mailbox, because the application
may be unable to send any.

> **Start**: Since 14:10 online payment does not work in your shop. Orders with cash on delivery and sales at the counter
> are not affected. We are working on it and will write again by 15:00.

> **End**: Online payment has worked again since 14:55. Payments made between 14:10 and 14:55 are being checked and appear
> in the orders by themselves. You do not have to do anything.

For lost data, name the exact period and what must be entered again.

## Afterwards

Within three working days for levels 1 and 2, in `docs/runbooks/incidents/<date>-<name>.md`, without customer data. It is about
what allowed the mistake, not about who made it.

```markdown
# <date>: <what customers noticed>

- Level, start, noticed (by whom or which alert), end:
- Affected: how many businesses, which functions, lost data or money:
- Timeline:
- Cause, and why it was not noticed earlier:
- What helped, what was missing:
- To do, each with a name and a date (at least: would an alert or a test have caught it?):
```

Twice a year, practise one of these without warning: the worker is stopped, a wrong SMTP password, and a
[restored database](database-recovery.md).
