#!/usr/bin/env bash
# Restores a backup into a database (default: a scratch database for restore drills).
# Usage: infrastructure/scripts/restore-db.sh <backup-file> [target-db]
set -euo pipefail
FILE="${1:?backup file required}"
TARGET="${2:-zylvexa_restore_drill}"
USER="${POSTGRES_USER:-zylvexa}"

if [[ "$FILE" == *.gpg ]]; then
  gpg --batch --decrypt "$FILE" > "${FILE%.gpg}"
  FILE="${FILE%.gpg}"
fi

docker compose exec -T postgres psql -U "$USER" -d postgres -c "DROP DATABASE IF EXISTS \"$TARGET\";" -c "CREATE DATABASE \"$TARGET\";"
docker compose exec -T postgres pg_restore -U "$USER" -d "$TARGET" --no-owner < "$FILE"
docker compose exec -T postgres psql -U "$USER" -d "$TARGET" -c "SELECT count(*) AS tenants FROM tenants;"
echo "Restored $FILE into $TARGET"
