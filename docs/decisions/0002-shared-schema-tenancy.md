# 0002: Shared-schema multi-tenancy

**Decision**: single database and schema with `tenant_id`, composite foreign keys, and
membership-based tenant resolution per request. **Rejected**: schema-per-tenant (migration fan-out)
and database-per-tenant (cost). Row-level security can be added later as defence in depth.
