# Used by the other scripts here; does nothing alone.
# Backups hold customer data: only the user who makes them may read them.
umask 077
# Found from here, so that the scripts also work from another directory, as when cron starts them.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

# Runs a command in the PostgreSQL container, as the database user of this server.
in_postgres() {
  docker compose -f "$ROOT/docker-compose.yml" exec -T postgres \
    sh -c 'export PGUSER="$POSTGRES_USER"; exec "$@"' sh "$@"
}

LIVE="${POSTGRES_DB:-$(in_postgres printenv POSTGRES_DB)}"
