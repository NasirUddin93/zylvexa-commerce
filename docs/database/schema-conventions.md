# Schema conventions

- Primary keys: UUID v7 (`@default(uuid(7))`), time-ordered for index locality.
- Tables and columns in `snake_case` (`@@map`/`@map`); Prisma models in PascalCase.
- Timestamps: `timestamptz(3)`; `created_at` everywhere, `updated_at` on mutable rows.
- Tenant-owned rows: `tenant_id` + `@@unique([tenantId, id])` + composite foreign keys.
- Money: `Decimal(19,4)` + `currency Char(3)`; never floats. Quantities: integers.
- Business uniqueness is per tenant, e.g. `@@unique([tenantId, sku])`, `@@unique([tenantId, slug])`.
- Soft lifecycle instead of delete for business records (products are ARCHIVED, members SUSPENDED).
- Invariants that must survive application bugs are enforced in SQL (see the init migration):
  non-negative stock, `reserved <= on_hand`, non-zero movement quantities, distinct transfer
  warehouses, non-negative prices, tax rate 0–100, lowercase emails.
- `inventory_movements`, `audit_logs`, `pos_payments`, `pos_cash_movements`, `order_payments`,
  `order_status_history`, `shipment_events` and `webhook_events` are **append-only** (triggers reject UPDATE/DELETE).
- Human-readable document numbers (e.g. `TRF-000001`) come from `tenant_counters`, incremented
  inside the business transaction.
