-- CreateEnum
CREATE TYPE "SupplierPaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'MOBILE_BANKING', 'CARD', 'CHEQUE', 'OTHER');

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "method" "SupplierPaymentMethod" NOT NULL,
    "reference" VARCHAR(100),
    "paid_on" DATE NOT NULL,
    "note" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(3),
    "voided_by_id" UUID,
    "void_reason" VARCHAR(500),

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_payments_tenant_id_supplier_id_idx" ON "supplier_payments"("tenant_id", "supplier_id");

-- CreateIndex
CREATE INDEX "supplier_payments_tenant_id_paid_on_idx" ON "supplier_payments"("tenant_id", "paid_on");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_tenant_id_number_key" ON "supplier_payments"("tenant_id", "number");

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ───────────── Hand-written constraints ─────────────

ALTER TABLE "supplier_payments"
  ADD CONSTRAINT "supplier_payments_amount_chk" CHECK ("amount" > 0),
  ADD CONSTRAINT "supplier_payments_void_chk" CHECK (
    ("voided_at" IS NULL) = ("voided_by_id" IS NULL) AND ("voided_at" IS NULL) = ("void_reason" IS NULL)
  );

-- ───────────── Permission backfill for existing tenants ─────────────
-- New tenants get this from SYSTEM_ROLES; roles created earlier need it added here.

INSERT INTO "permissions" ("id", "key", "description") VALUES
  (gen_random_uuid(), 'purchases.pay', 'View what is owed to suppliers, and record and void supplier payments')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT ro."id", p."id"
FROM "roles" ro
JOIN "permissions" p ON p."key" = 'purchases.pay'
WHERE ro."is_system" AND ro."name" IN ('Owner', 'Admin', 'Accountant')
ON CONFLICT DO NOTHING;
