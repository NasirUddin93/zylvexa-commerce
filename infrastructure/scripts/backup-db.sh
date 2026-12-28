#!/usr/bin/env bash
# Daily logical backup of PostgreSQL. Encrypts with GPG when BACKUP_GPG_RECIPIENT is set.
# Usage: infrastructure/scripts/backup-db.sh [output-dir]
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/postgres.sh"
OUT_DIR="${1:-$ROOT/infrastructure/backups}"
FILE="$OUT_DIR/zylvexa-$(date -u +%Y%m%dT%H%M%SZ).dump${BACKUP_GPG_RECIPIENT:+.gpg}"

# Encrypts on the way to the disk, so that no readable copy is ever on it. A server has only the public key and
# cannot know whom it belongs to, so gpg must not ask for that.
encrypt() {
  if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
    gpg --batch --trust-model always --encrypt --recipient "$BACKUP_GPG_RECIPIENT"
  else
    cat
  fi
}

mkdir -p "$OUT_DIR"
# Gets its real name when it is complete, so that nobody takes half a backup for a whole one.
trap 'rm -f "$FILE.partial"' EXIT
in_postgres pg_dump -d "$LIVE" --format=custom --no-owner | encrypt > "$FILE.partial"
mv "$FILE.partial" "$FILE"

# Tells the monitoring, which raises an alarm when this is too long ago. The backup is good without it, for example
# when the running version does not have the table yet.
if [[ "${BACKUP_RECORD:-yes}" == yes ]]; then
  in_postgres psql -d "$LIVE" -qc "INSERT INTO backup_runs (file_name, size_bytes)
    VALUES ('$(basename "$FILE")', $(stat -c %s "$FILE"))" || echo "WARNING: the monitoring was not told" >&2
fi

# Retention: keep 14 days locally (off-site copies follow their own policy).
find "$OUT_DIR" -name 'zylvexa-*.dump*' -mtime +14 -delete
echo "Backup written: $FILE"
