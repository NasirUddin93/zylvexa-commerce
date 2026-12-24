-- CreateTable
CREATE TABLE "pos_returns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "sale_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "reason" "OrderReturnReason" NOT NULL,
    "note" VARCHAR(500),
    "net_total" DECIMAL(19,4) NOT NULL,
    "tax_total" DECIMAL(19,4) NOT NULL,
    "total" DECIMAL(19,4) NOT NULL,
    "refund_method" "PosPaymentMethod" NOT NULL,
    "refund_reference" VARCHAR(100),
    "created_by_id" UUID NOT NULL,
    "created_by_name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_return_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "sale_item_id" UUID NOT NULL,
    "restocked_quantity" INTEGER NOT NULL,
    "discarded_quantity" INTEGER NOT NULL,
    "net_total" DECIMAL(19,4) NOT NULL,
    "tax_total" DECIMAL(19,4) NOT NULL,

    CONSTRAINT "pos_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pos_returns_tenant_id_sale_id_idx" ON "pos_returns"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "pos_returns_tenant_id_session_id_idx" ON "pos_returns"("tenant_id", "session_id");

-- CreateIndex
CREATE INDEX "pos_returns_tenant_id_created_at_idx" ON "pos_returns"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pos_returns_tenant_id_number_key" ON "pos_returns"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "pos_returns_tenant_id_id_key" ON "pos_returns"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "pos_return_items_tenant_id_sale_item_id_idx" ON "pos_return_items"("tenant_id", "sale_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "pos_return_items_return_id_sale_item_id_key" ON "pos_return_items"("return_id", "sale_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "pos_sale_items_tenant_id_id_key" ON "pos_sale_items"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "pos_returns" ADD CONSTRAINT "pos_returns_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "pos_sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_returns" ADD CONSTRAINT "pos_returns_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "pos_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_returns" ADD CONSTRAINT "pos_returns_tenant_id_warehouse_id_fkey" FOREIGN KEY ("tenant_id", "warehouse_id") REFERENCES "warehouses"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_return_items" ADD CONSTRAINT "pos_return_items_tenant_id_return_id_fkey" FOREIGN KEY ("tenant_id", "return_id") REFERENCES "pos_returns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_return_items" ADD CONSTRAINT "pos_return_items_tenant_id_sale_item_id_fkey" FOREIGN KEY ("tenant_id", "sale_item_id") REFERENCES "pos_sale_items"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ───────────── Rules that Prisma cannot express ─────────────

ALTER TABLE "pos_returns"
  ADD CONSTRAINT "pos_returns_amounts_chk" CHECK (
    "net_total" >= 0 AND "tax_total" >= 0 AND "total" = "net_total" + "tax_total"
  );

ALTER TABLE "pos_return_items"
  ADD CONSTRAINT "pos_return_items_quantity_chk" CHECK (
    "restocked_quantity" >= 0 AND "discarded_quantity" >= 0
    AND "restocked_quantity" + "discarded_quantity" > 0
  ),
  ADD CONSTRAINT "pos_return_items_amounts_chk" CHECK ("net_total" >= 0 AND "tax_total" >= 0);

CREATE TRIGGER pos_returns_append_only
  BEFORE UPDATE OR DELETE ON "pos_returns"
  FOR EACH ROW EXECUTE FUNCTION zylvexa_reject_mutation();

CREATE TRIGGER pos_return_items_append_only
  BEFORE UPDATE OR DELETE ON "pos_return_items"
  FOR EACH ROW EXECUTE FUNCTION zylvexa_reject_mutation();

-- ───────────── Permission backfill for existing tenants ─────────────
-- New tenants get this from SYSTEM_ROLES; roles created earlier need it added here.

INSERT INTO "permissions" ("id", "key", "description") VALUES
  (gen_random_uuid(), 'pos.refund', 'Take back goods sold through POS, and view every POS sale')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT ro."id", p."id"
FROM "roles" ro
CROSS JOIN "permissions" p
WHERE ro."is_system"
  AND ro."name" IN ('Owner', 'Admin', 'Manager')
  AND p."key" = 'pos.refund'
ON CONFLICT DO NOTHING;
