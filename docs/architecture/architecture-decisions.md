# Architecture decisions (summary)

Full records are in [`../decisions`](../decisions). Summary:

| #    | Decision                                                               | Status   |
| ---- | ---------------------------------------------------------------------- | -------- |
| 0001 | Modular monolith, NestJS modules with explicit exports                 | Accepted |
| 0002 | Shared-schema multi-tenancy with `tenant_id` + composite foreign keys  | Accepted |
| 0003 | Inventory as an append-only ledger with a single write path            | Accepted |
| 0004 | Transactional outbox + BullMQ for side effects                         | Accepted |
| 0005 | Short-lived JWT + rotating opaque refresh tokens in an httpOnly cookie | Accepted |
| 0006 | Money as `Decimal(19,4)` in the DB and decimal strings in the API      | Accepted |
| 0007 | Opaque, database-checked session tokens for storefront customers       | Accepted |
| 0008 | Online payments through each business's own merchant account           | Accepted |
