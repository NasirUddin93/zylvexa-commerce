#!/usr/bin/env bash
# Restores a backup into a database (default: a scratch database for restore drills).
# Usage: infrastructure/scripts/restore-db.sh <backup-file> [target-db]
set -euo pipefail
umask 077
FILE="${1:?backup file required}"
TARGET="${2:-zylvexa_restore_drill}"
USER="${POSTGRES_USER:-zylvexa}"

# Decrypts into the database directly, so that no readable copy stays on the disk.
read_backup() {
  if [[ "$FILE" == *.gpg ]]; then gpg --batch --decrypt "$FILE"; else cat "$FILE"; fi
}

docker compose exec -T postgres psql -U "$USER" -d postgres -c "DROP DATABASE IF EXISTS \"$TARGET\";" -c "CREATE DATABASE \"$TARGET\";"
read_backup | docker compose exec -T postgres pg_restore -U "$USER" -d "$TARGET" --no-owner
docker compose exec -T postgres psql -U "$USER" -d "$TARGET" -c "SELECT count(*) AS tenants FROM tenants;"
echo "Restored $FILE into $TARGET"
