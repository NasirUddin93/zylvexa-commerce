# Runbook: database recovery

For lost or damaged data. When PostgreSQL only does not answer, see
[incident response](incident-response.md#the-database-does-not-answer): a restore would lose sales.

1. Declare the incident; stop the API and worker to prevent further writes: `docker compose stop api worker`.
2. If the damaged database can still be read, back it up too (`backup-db.sh <other dir>`). It has the sales made
   since the last good backup.
3. Decide the recovery point (last good backup or a PITR timestamp before the incident).
4. Restore into a **new** database: `infrastructure/scripts/restore-db.sh <file> zylvexa_recovered`, or provider PITR.
5. Validate what the script shows: the number of businesses, orders and sales, the time of the last change, and
   `stock_not_matching_its_ledger`, which must be 0.
6. Set `POSTGRES_DB=zylvexa_recovered` in `.env` (or `DATABASE_URL`, with a managed database). If the backup is older
   than the running version, run the migrations: `docker compose --profile app run --rm migrate`.
7. Start the API, then the worker: `docker compose --profile app up -d`. Watch health and error rate. The nightly
   backup reads the name from the same `.env`; run `backup-db.sh` once and check that it backs up the new database.
8. Compare with the outside world what happened after the recovery point: online payments with the merchant panel of
   SSLCommerz ([payment failure](payment-failure.md)), parcels with the courier, and stock by counting.
9. Communicate data loss window to affected tenants; write the post-mortem. Keep the old database until then.
