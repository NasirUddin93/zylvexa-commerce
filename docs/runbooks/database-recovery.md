# Runbook: database recovery

1. Declare the incident; stop the API and worker to prevent further writes.
2. Decide the recovery point (last good backup or a PITR timestamp before the incident).
3. Restore into a **new** database (`restore-db.sh <file> zylvexa_recovered` or provider PITR).
4. Validate: tenant counts, latest orders/adjustments, and that `inventory_balances.on_hand` equals
   `SUM(inventory_movements.quantity)` per balance.
5. Point `DATABASE_URL` at the recovered database, start API then worker, watch health and error rate.
6. Communicate data loss window to affected tenants; write the post-mortem.
