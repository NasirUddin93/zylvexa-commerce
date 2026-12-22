# 0004: Transactional outbox

**Decision**: write `outbox_events` inside the business transaction; a worker relay publishes to
BullMQ with `jobId = eventId`. **Consequences**: no lost or phantom side effects when a transaction
rolls back or Redis is down; consumers must be idempotent (`notification_logs`).
