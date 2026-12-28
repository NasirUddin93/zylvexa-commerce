# Backup and restore

The scripts are in `infrastructure/scripts` and use the PostgreSQL container of `docker-compose.yml`.

## Backup

`backup-db.sh [dir]` writes one compressed file to `infrastructure/backups` and deletes files older than 14 days.
Customers can go on working meanwhile. Nothing starts it by itself yet: on the server, add it to the crontab of a
user who may use Docker. It notes each success in the table `backup_runs`, and the alert `BackupMissing` comes when
the last one is older than 26 hours. This one runs every night at 20:00 UTC:

```
0 20 * * * BACKUP_GPG_RECIPIENT=<key> /srv/zylvexa/infrastructure/scripts/backup-db.sh
```

- Only the user who makes a backup can read it. With `BACKUP_GPG_RECIPIENT` it is encrypted before it reaches the
  disk. The server needs only the public key (`gpg --import`). Keep the private key somewhere else: with it on the
  server the encryption protects nothing, and without it the backups are lost.
- **Copy the files to another place**, encrypted. A backup on the same server is gone together with the server.
- Between two daily backups up to 24 hours of sales can be lost. With a managed PostgreSQL also keep PITR (WAL) for
  at least 7 days, which reduces that to minutes.

Not in the backup, so keep them separately: the `.env` values, above all `CREDENTIALS_ENCRYPTION_KEY`, without which
the saved payment and courier passwords cannot be read; and product images, of which it only has the addresses.

## Restore

`restore-db.sh <file> [new-db]` restores into a **new** database and shows what is in it. It refuses the name of an
existing one, so it can never overwrite the live database. Only names that end in `_drill` are replaced. If the file is
damaged or cannot be decrypted, it removes the new database again. In an emergency follow the
[runbook](../runbooks/database-recovery.md).

## Restore drill

Every month, and after changes to the scripts:

```bash
infrastructure/scripts/restore-drill.sh
```

It makes a backup, restores it into `zylvexa_restore_drill` and compares every row of every table, and all indexes,
constraints, triggers and functions, with the live database, from which it only reads. Then it deletes both copies.
Tables that customers changed in the meantime are counted, but cannot be compared, so run it at a quiet time.

It does not touch the files made earlier. Twice a year also take one **from the other place**, on a computer that has
the private key, and restore it with `restore-db.sh`.

### Results

24 December 2026, PostgreSQL 16 on a desktop computer (Intel i3-8100):

| Database                                             | Backup     | Restore | Result                                                                     |
| ---------------------------------------------------- | ---------- | ------- | -------------------------------------------------------------------------- |
| Load test: 90 MB, 225,583 rows                       | 1 s, 11 MB | 5 s     | everything is the same                                                     |
| The same during the load test (50 tills, 5 orders/s) | 2 s, 11 MB | 6 s     | 19 tables had changed, the other 58 are the same; stock matched its ledger |
| What nine of the e2e suites leave behind, one by one | under 1 s  | 2 s     | everything is the same                                                     |

- The API and the worker ran on a restored copy: signing in, selling at a till that was open, and ordering online
  worked, receipt and order numbers continued, and each of the 377 waiting emails was sent once.
- The drill noticed one changed letter, one missing row and one missing trigger.
- A backup that fails, a file that was cut off and a missing private key leave nothing behind and end with an error.

Not tested: PITR, a copy from another place, and a database of many gigabytes. `restore-drill.sh` shows how long
yours takes; that is the shortest time an outage with a restore can last.

## Redis

Redis holds the jobs that are waiting. Schedules come back when the worker starts, and events that are still
`PENDING` in `outbox_events` are sent. Emails that were already in the queue are **not** sent by themselves when Redis
loses its data. This puts them there again; what was sent is skipped:

```sql
UPDATE outbox_events e SET status = 'PENDING'
WHERE status = 'PUBLISHED' AND created_at > now() - interval '1 day'
  AND NOT EXISTS (SELECT 1 FROM notification_logs n WHERE n.event_id = e.id);
```
