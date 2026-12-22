# Staging

- Same images as production, built by CI from `develop`; separate database, Redis, SMTP sandbox.
- Seed with `pnpm db:seed` (never in production). Use a wildcard DNS `*.staging.<domain>` and set
  `STOREFRONT_ROOT_DOMAIN=staging.<domain>`.
- Every release goes to staging first: run migrations, the e2e suite against staging data, and a
  manual smoke test (login, create product, adjust stock, storefront page).
