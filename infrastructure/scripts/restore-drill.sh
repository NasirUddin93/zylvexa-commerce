#!/usr/bin/env bash
# Proves that the backups can be used: makes one, restores it into a scratch database and compares every row and
# rule with the live database, which it only reads. Deletes both copies afterwards.
# Usage: infrastructure/scripts/restore-drill.sh
set -euo pipefail
SCRIPTS="$(dirname "${BASH_SOURCE[0]}")"
source "$SCRIPTS/postgres.sh"
# sort and comm must agree on the order of the names.
export LC_ALL=C
COPY=zylvexa_restore_drill
DIR="$(mktemp -d)"
trap 'rm -rf "$DIR"' EXIT

# One line per table: its name, how many rows it has, and a checksum that does not depend on their order.
contents() {
  in_postgres psql -d "$1" -At -F ' ' -c "
    SELECT table_name, (xpath('/row/f/text()', query_to_xml(format(
      'SELECT count(*) || '' '' || coalesce(sum(hashtextextended(t::text, 0)), 0) AS f FROM %I t', table_name
    ), false, true, '')))[1]
    FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'" | sort
}
# Tables, indexes, constraints, triggers and functions. The two excluded lines are random.
rules() {
  in_postgres pg_dump -d "$1" --schema-only --no-owner | grep -vE '^\\(un)?restrict '
}

contents "$LIVE" > "$DIR/before"
SECONDS=0
BACKUP_RECORD=no "$SCRIPTS/backup-db.sh" "$DIR"
echo "Backup: $SECONDS s, $(du -h "$DIR"/*.dump* | cut -f1)"
contents "$LIVE" > "$DIR/after"
SECONDS=0
"$SCRIPTS/restore-db.sh" "$DIR"/*.dump* "$COPY"
echo "Restore: $SECONDS s"

contents "$COPY" > "$DIR/copy"
rules "$LIVE" > "$DIR/live.sql"
rules "$COPY" > "$DIR/copy.sql"
# What customers changed meanwhile cannot be compared, everything else must be the same.
comm -12 "$DIR/before" "$DIR/after" > "$DIR/quiet"
CHANGED=$(($(wc -l < "$DIR/before") - $(wc -l < "$DIR/quiet")))
if ! comm -23 "$DIR/quiet" "$DIR/copy" | diff /dev/null - || ! diff "$DIR/live.sql" "$DIR/copy.sql"; then
  echo "FAILED: the lines above are different. The copy is still in $COPY" >&2
  exit 1
fi
in_postgres psql -d postgres -qc "DROP DATABASE \"$COPY\""
awk -v changed="$CHANGED" '{ rows += $2; empty += $2 == 0 } END {
  print "OK: " NR " tables with " rows " rows are the same (" empty " empty), and so are all rules."
  if (changed) print changed " tables changed during the backup and were not compared."
}' "$DIR/quiet"
