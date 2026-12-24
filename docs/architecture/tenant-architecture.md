# Tenant architecture

- **Model**: one database, shared schema. Every tenant-owned table has `tenant_id`.
- **Integrity**: tenant-owned tables expose `@@unique([tenantId, id])`, and child rows reference
  parents through composite foreign keys `(tenant_id, parent_id)`. A row can therefore never point
  at another tenant's data, even if application code has a bug.
- **Tenant selection**: authenticated clients send `x-tenant-id`. `TenantAccessGuard` loads the
  caller's **active membership** for that tenant from the database on every request (never from
  the JWT), with roles, permissions and branch grants, and builds a `TenantContext`.
- **Query scoping**: services receive `TenantContext` and always filter by `ctx.tenantId`. Records
  are looked up with `findFirst({ where: { id, tenantId } })`, so another tenant's id returns 404,
  never 403 (no existence oracle).
- **Branch scoping**: a role with `allBranches` sees every branch; otherwise only
  `MembershipBranch` grants apply (`branchScope`, `assertBranchAccess` in
  `common/context/tenant-context.ts`). Warehouses inherit their branch's scope.
- **Storefront**: the public API resolves the store from `x-storefront-host`:
  `<slug>.<STOREFRONT_ROOT_DOMAIN>` or a verified `TenantDomain`. Custom domains are verified by a
  DNS TXT record `_zylvexa.<domain>` = `zylvexa-verify=<token>`. Several businesses may claim a domain, but a
  partial unique index lets only one verify it, so a claim cannot keep the real owner out. Only ACTIVE products/variants of
  ACTIVE tenants are exposed, and cost price is never returned.
- **Customers**: a storefront customer belongs to one tenant. `CustomerAuthGuard` takes the tenant from
  the host and finds the session only within it, so a token from one store is invalid at another
  (see [online orders](online-orders.md)).
- **Caching**: cache keys are namespaced per tenant with a version counter
  (`CacheService.bump(tenantId, ns)`) so invalidation is O(1) and cannot leak across tenants.
- **Tests**: `test/security.e2e-spec.ts` calls every registered route without a login, and those with ids
  with the ids of another business; a new route fails it until it is added. `test/tenancy.e2e-spec.ts` covers cross-tenant reads/writes, forged tenant headers,
  branch restrictions, and privilege escalation. `test/orders.e2e-spec.ts` covers customers of two stores.
