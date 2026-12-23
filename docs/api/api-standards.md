# API standards

- Base path `/api/v1`; health and metrics are version-neutral (`/api/health/live`, `/api/health/ready`, `/api/metrics`).
- Interactive docs: `/api/docs` (disabled when `SWAGGER_ENABLED=false`).
- Tenant-scoped routes require `Authorization: Bearer <access token>` and `x-tenant-id: <tenant uuid>`.
- JSON only, body limit 1 MB, unknown properties rejected (`VALIDATION_ERROR`).

## Envelopes

```json
{ "success": true, "message": "Product created", "data": { }, "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 } }
{ "success": false, "message": "Insufficient stock", "error": { "code": "INSUFFICIENT_STOCK", "details": [], "correlationId": "…" } }
```

## Pagination, filtering, sorting

`?page=1&limit=20` (max 100), plus endpoint-specific filters such as `search`, `status`,
`categoryId`, `warehouseId`, `variantId`. Lists return `meta`.

## Idempotency

Mutations that move stock (adjustments, transfers and their transitions, reservations, goods receipts, supplier returns, POS sales), POS session opening, closing and cash movements, purchase-order creation and supplier payments require an
`Idempotency-Key` header (UUID recommended). The same key + same body replays the stored response
with `Idempotent-Replayed: true`; the same key with a different body returns
`422 IDEMPOTENCY_KEY_REUSED`; a concurrent duplicate returns `409 IDEMPOTENCY_IN_PROGRESS`.
Keys are scoped to the user + tenant and expire after 24 hours.

## Correlation

Send `x-correlation-id` to trace a request; otherwise one is generated and returned in the response
header and in every error body.
