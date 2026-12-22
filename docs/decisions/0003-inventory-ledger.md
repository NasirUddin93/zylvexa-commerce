# 0003: Inventory ledger

**Decision**: `inventory_balances` holds current quantities; every change appends an immutable
`inventory_movements` row in the same transaction via `StockLedgerService` (row locks, sorted lock
order, DB CHECKs). Reservations decrease _available_ (`on_hand - reserved`) without moving stock.
**Consequences**: auditable history, no overselling under concurrency (tested with 25 parallel
requests), and every future module (POS, orders, purchasing, returns) reuses the same path.
