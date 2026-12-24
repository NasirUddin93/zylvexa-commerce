# Backup and restore

- Daily logical backup: `infrastructure/scripts/backup-db.sh [dir]` (custom format, optional GPG
  encryption via `BACKUP_GPG_RECIPIENT`, 14-day local retention). Only the user who makes it can read the file.
  Copy off-site, and set the GPG recipient for copies that leave the server.
- Managed Postgres: additionally keep PITR (WAL) for at least 7 days.
- Restore drill (monthly): `infrastructure/scripts/restore-db.sh <file> zylvexa_restore_drill`,
  then check row counts and run the app against it read-only.
- Redis holds no source-of-truth data except queued jobs; pending work is re-created from the
  outbox table, so losing Redis delays but does not lose notifications.
