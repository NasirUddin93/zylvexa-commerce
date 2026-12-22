# 0001: Modular monolith

**Context**: a small team; strong consistency needed between orders, payments and stock.
**Decision**: one NestJS application split into modules with explicit exports, plus a worker
process from the same codebase. No direct table access across modules; side effects via outbox.
**Consequences**: simple deployment and transactions; modules can be extracted later along the
boundaries in `architecture/module-boundaries.md`.
