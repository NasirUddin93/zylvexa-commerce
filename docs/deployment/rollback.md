# Rollback

1. Application-only problem: redeploy the previous image tag for api/worker/admin/storefront.
2. Migrations are forward-only and backward-compatible (expand/contract), so the previous version
   runs against the new schema. Do not roll back migrations in place.
3. A destructive or broken migration: stop writes (scale API to 0 / maintenance page), restore from
   the pre-deploy backup or PITR timestamp, redeploy the previous tag, then post-mortem.
4. Record the incident and the decision ([incident response](../runbooks/incident-response.md#afterwards)).
