# Migration policy

1. Change `schema.prisma`, then run `pnpm db:migrate` (dev) to generate a migration. Review the SQL.
2. Hand-written SQL (CHECK constraints, triggers, partial indexes) is appended to the generated
   migration file, never applied manually.
3. Migrations are **forward-only** in shared environments. Never edit a migration that has been
   applied outside your machine.
4. Use expand → migrate → contract for breaking changes: add nullable column / new table, deploy
   code that writes both, backfill in batches, then drop the old structure in a later release.
5. Production applies migrations with `prisma migrate deploy` as a separate step (`migrate` service
   in docker-compose) **before** the new API version starts, after a fresh backup.
6. CI checks that migrations and the schema are in sync (`prisma migrate diff --exit-code`).
7. Large tables: create indexes `CONCURRENTLY` in a dedicated migration; avoid long locks.
