-- CreateEnum
CREATE TYPE "PosSessionStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "PosPaymentMethod" AS ENUM ('CASH', 'CARD', 'MOBILE');

-- CreateEnum
CREATE TYPE "PosCashMovementType" AS ENUM ('CASH_IN', 'CASH_OUT');

-- CreateTable
CREATE TABLE "pos_terminals" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pos_terminals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_sessions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "terminal_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "cashier_id" UUID NOT NULL,
    "cashier_name" VARCHAR(120) NOT NULL,
    "status" "PosSessionStatus" NOT NULL DEFAULT 'OPEN',
    "currency" CHAR(3) NOT NULL,
    "opening_cash" DECIMAL(19,4) NOT NULL,
    "expected_cash" DECIMAL(19,4),
    "counted_cash" DECIMAL(19,4),
    "cash_difference" DECIMAL(19,4),
    "closing_note" VARCHAR(500),
    "closed_by_id" UUID,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "pos_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_sales" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "session_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "subtotal" DECIMAL(19,4) NOT NULL,
    "discount_total" DECIMAL(19,4) NOT NULL,
    "tax_total" DECIMAL(19,4) NOT NULL,
    "total" DECIMAL(19,4) NOT NULL,
    "change_due" DECIMAL(19,4) NOT NULL,
    "note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_sale_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "product_name" VARCHAR(200) NOT NULL,
    "variant_name" VARCHAR(200) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(19,4) NOT NULL,
    "unit_cost" DECIMAL(19,4) NOT NULL,
    "tax_rate" DECIMAL(7,4) NOT NULL,
    "subtotal" DECIMAL(19,4) NOT NULL,
    "discount_total" DECIMAL(19,4) NOT NULL,
    "tax_total" DECIMAL(19,4) NOT NULL,

    CONSTRAINT "pos_sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "method" "PosPaymentMethod" NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "tendered" DECIMAL(19,4) NOT NULL,
    "reference" VARCHAR(100),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_cash_movements" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "type" "PosCashMovementType" NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_cash_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pos_terminals_tenant_id_warehouse_id_idx" ON "pos_terminals"("tenant_id", "warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "pos_terminals_tenant_id_code_key" ON "pos_terminals"("tenant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "pos_terminals_tenant_id_id_key" ON "pos_terminals"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "pos_sessions_tenant_id_terminal_id_idx" ON "pos_sessions"("tenant_id", "terminal_id");

-- CreateIndex
CREATE INDEX "pos_sessions_tenant_id_cashier_id_idx" ON "pos_sessions"("tenant_id", "cashier_id");

-- CreateIndex
CREATE INDEX "pos_sessions_tenant_id_closed_at_idx" ON "pos_sessions"("tenant_id", "closed_at");

-- CreateIndex
CREATE UNIQUE INDEX "pos_sessions_tenant_id_number_key" ON "pos_sessions"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "pos_sessions_tenant_id_id_key" ON "pos_sessions"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "pos_sales_tenant_id_session_id_idx" ON "pos_sales"("tenant_id", "session_id");

-- CreateIndex
CREATE INDEX "pos_sales_tenant_id_created_at_idx" ON "pos_sales"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pos_sales_tenant_id_number_key" ON "pos_sales"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "pos_sales_tenant_id_id_key" ON "pos_sales"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "pos_sale_items_tenant_id_variant_id_idx" ON "pos_sale_items"("tenant_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "pos_sale_items_sale_id_variant_id_key" ON "pos_sale_items"("sale_id", "variant_id");

-- CreateIndex
CREATE INDEX "pos_payments_tenant_id_sale_id_idx" ON "pos_payments"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "pos_cash_movements_tenant_id_session_id_idx" ON "pos_cash_movements"("tenant_id", "session_id");

-- AddForeignKey
ALTER TABLE "pos_terminals" ADD CONSTRAINT "pos_terminals_tenant_id_warehouse_id_fkey" FOREIGN KEY ("tenant_id", "warehouse_id") REFERENCES "warehouses"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_sessions" ADD CONSTRAINT "pos_sessions_tenant_id_terminal_id_fkey" FOREIGN KEY ("tenant_id", "terminal_id") REFERENCES "pos_terminals"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_sessions" ADD CONSTRAINT "pos_sessions_tenant_id_warehouse_id_fkey" FOREIGN KEY ("tenant_id", "warehouse_id") REFERENCES "warehouses"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "pos_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_tenant_id_warehouse_id_fkey" FOREIGN KEY ("tenant_id", "warehouse_id") REFERENCES "warehouses"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_sale_items" ADD CONSTRAINT "pos_sale_items_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "pos_sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_sale_items" ADD CONSTRAINT "pos_sale_items_tenant_id_variant_id_fkey" FOREIGN KEY ("tenant_id", "variant_id") REFERENCES "product_variants"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_payments" ADD CONSTRAINT "pos_payments_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "pos_sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_cash_movements" ADD CONSTRAINT "pos_cash_movements_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "pos_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ───────────── Hand-written constraints ─────────────

-- One open session per terminal and per cashier, even under concurrent requests.
CREATE UNIQUE INDEX "pos_sessions_open_terminal_key" ON "pos_sessions"("tenant_id", "terminal_id") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "pos_sessions_open_cashier_key" ON "pos_sessions"("tenant_id", "cashier_id") WHERE "status" = 'OPEN';

ALTER TABLE "pos_sessions"
  ADD CONSTRAINT "pos_sessions_opening_cash_chk" CHECK ("opening_cash" >= 0),
  ADD CONSTRAINT "pos_sessions_closing_chk" CHECK (
    ("status" = 'OPEN' AND "closed_at" IS NULL AND "closed_by_id" IS NULL
      AND "expected_cash" IS NULL AND "counted_cash" IS NULL AND "cash_difference" IS NULL)
    OR
    ("status" = 'CLOSED' AND "closed_at" IS NOT NULL AND "closed_by_id" IS NOT NULL
      AND "expected_cash" IS NOT NULL AND "counted_cash" IS NOT NULL AND "cash_difference" IS NOT NULL
      AND "expected_cash" >= 0 AND "counted_cash" >= 0
      AND "cash_difference" = "counted_cash" - "expected_cash")
  );

ALTER TABLE "pos_sales"
  ADD CONSTRAINT "pos_sales_amounts_chk" CHECK (
    "subtotal" >= 0 AND "discount_total" >= 0 AND "discount_total" <= "subtotal"
    AND "tax_total" >= 0 AND "change_due" >= 0
    AND "total" = "subtotal" - "discount_total" + "tax_total"
  );

ALTER TABLE "pos_sale_items"
  ADD CONSTRAINT "pos_sale_items_quantity_chk" CHECK ("quantity" > 0),
  ADD CONSTRAINT "pos_sale_items_amounts_chk" CHECK (
    "unit_price" >= 0 AND "tax_rate" >= 0 AND "tax_rate" <= 100 AND "tax_total" >= 0
    AND "discount_total" >= 0 AND "discount_total" <= "subtotal"
  );

ALTER TABLE "pos_payments"
  ADD CONSTRAINT "pos_payments_amount_chk" CHECK (
    "amount" > 0 AND "tendered" >= "amount" AND ("method" = 'CASH' OR "tendered" = "amount")
  );

ALTER TABLE "pos_cash_movements"
  ADD CONSTRAINT "pos_cash_movements_amount_chk" CHECK ("amount" > 0);

CREATE TRIGGER pos_payments_append_only
  BEFORE UPDATE OR DELETE ON "pos_payments"
  FOR EACH ROW EXECUTE FUNCTION zylvexa_reject_mutation();

CREATE TRIGGER pos_cash_movements_append_only
  BEFORE UPDATE OR DELETE ON "pos_cash_movements"
  FOR EACH ROW EXECUTE FUNCTION zylvexa_reject_mutation();

-- ───────────── Permission backfill for existing tenants ─────────────
-- New tenants get these from SYSTEM_ROLES; roles created earlier need them added here.

INSERT INTO "permissions" ("id", "key", "description") VALUES
  (gen_random_uuid(), 'pos.discount', 'Give discounts on POS sales'),
  (gen_random_uuid(), 'pos.manage', 'Manage POS terminals, and view and close every cashier session')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT ro."id", p."id"
FROM "roles" ro
CROSS JOIN "permissions" p
WHERE ro."is_system"
  AND ro."name" IN ('Owner', 'Admin', 'Manager')
  AND p."key" IN ('pos.discount', 'pos.manage')
ON CONFLICT DO NOTHING;
