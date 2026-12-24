-- Reports read these tables by business and period.

-- CreateIndex
CREATE INDEX "inventory_movements_tenant_id_created_at_idx" ON "inventory_movements"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "order_payments_tenant_id_created_at_idx" ON "order_payments"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "order_returns_tenant_id_received_at_idx" ON "order_returns"("tenant_id", "received_at");

-- CreateIndex
CREATE INDEX "order_status_history_tenant_id_to_status_created_at_idx" ON "order_status_history"("tenant_id", "to_status", "created_at");

-- CreateIndex
CREATE INDEX "pos_payments_tenant_id_created_at_idx" ON "pos_payments"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "refunds_tenant_id_completed_at_idx" ON "refunds"("tenant_id", "completed_at");
