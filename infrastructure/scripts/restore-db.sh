#!/usr/bin/env bash
# Restores a backup into a new database (default: a scratch database for restore drills).
# Usage: infrastructure/scripts/restore-db.sh <backup-file> [new-db]
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/postgres.sh"
FILE="${1:?backup file required}"
TARGET="${2:-zylvexa_restore_drill}"

# Decrypts into the database directly, so that no readable copy stays on the disk.
read_backup() {
  if [[ "$FILE" == *.gpg ]]; then gpg --batch --decrypt "$FILE"; else cat "$FILE"; fi
}

# Only the copy of an earlier drill is replaced. Any other database must be new, so that a wrong name can never
# delete the live one.
if [[ "$TARGET" == *_drill ]]; then
  in_postgres psql -d postgres -qc 'SET client_min_messages = warning' -c "DROP DATABASE IF EXISTS \"$TARGET\""
fi
in_postgres psql -d postgres -qc "CREATE DATABASE \"$TARGET\""
# All or nothing: a damaged backup must not leave a database that looks usable.
trap 'in_postgres psql -d postgres -qc "DROP DATABASE \"$TARGET\""; echo "FAILED: $TARGET was removed" >&2' ERR
read_backup | in_postgres pg_restore -d "$TARGET" --no-owner --single-transaction
# A backup has no statistics, without which PostgreSQL chooses slow plans.
in_postgres psql -d "$TARGET" -qc 'ANALYZE'
trap - ERR

echo "Restored $FILE into $TARGET:"
in_postgres psql -d "$TARGET" -x -P footer=off -c "
  SELECT (SELECT count(*) FROM tenants) AS businesses,
    (SELECT count(*) FROM orders) AS orders,
    (SELECT count(*) FROM pos_sales) AS pos_sales,
    (SELECT max(created_at) FROM audit_logs) AS last_change,
    (SELECT count(*) FROM inventory_balances b WHERE on_hand <> (
      SELECT coalesce(sum(quantity), 0) FROM inventory_movements m
      WHERE (m.tenant_id, m.warehouse_id, m.variant_id) = (b.tenant_id, b.warehouse_id, b.variant_id)
    )) AS stock_not_matching_its_ledger"
