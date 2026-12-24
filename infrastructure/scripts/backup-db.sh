#!/usr/bin/env bash
# Daily logical backup of PostgreSQL. Encrypts with GPG when BACKUP_GPG_RECIPIENT is set.
# Usage: infrastructure/scripts/backup-db.sh [output-dir]
set -euo pipefail
# Customer data: only the user who makes the backup may read it.
umask 077
OUT_DIR="${1:-infrastructure/backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT_DIR"
FILE="$OUT_DIR/zylvexa-$STAMP.dump"

docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-zylvexa}" -d "${POSTGRES_DB:-zylvexa}" --format=custom --no-owner > "$FILE"

if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes --encrypt --recipient "$BACKUP_GPG_RECIPIENT" --output "$FILE.gpg" "$FILE"
  rm -f "$FILE"
  FILE="$FILE.gpg"
fi

# Retention: keep 14 days locally (off-site copies follow their own policy).
find "$OUT_DIR" -name 'zylvexa-*.dump*' -mtime +14 -delete
echo "Backup written: $FILE"
