-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('SSLCOMMERZ');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REVIEW');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "RefundChannel" AS ENUM ('PROVIDER', 'MANUAL');

-- AlterEnum
ALTER TYPE "OrderPaymentMethod" ADD VALUE 'ONLINE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrderPaymentStatus" ADD VALUE 'PARTIALLY_REFUNDED';
ALTER TYPE "OrderPaymentStatus" ADD VALUE 'REFUNDED';

-- AlterTable
ALTER TABLE "order_payments" ADD COLUMN     "payment_id" UUID,
ALTER COLUMN "received_by_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "order_status_history" ADD COLUMN     "is_automatic" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "paid_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
ADD COLUMN     "payment_due_at" TIMESTAMPTZ(3),
ADD COLUMN     "refunded_total" DECIMAL(19,4) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "payment_accounts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "is_live" BOOLEAN NOT NULL DEFAULT false,
    "merchant_id" VARCHAR(100) NOT NULL,
    "secret_encrypted" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "is_live" BOOLEAN NOT NULL,
    "merchant_id" VARCHAR(100) NOT NULL,
    "reference" VARCHAR(40) NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amount" DECIMAL(19,4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "redirect_url" VARCHAR(1000),
    "provider_transaction_id" VARCHAR(100),
    "channel" VARCHAR(100),
    "note" VARCHAR(500),
    "checked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "order_payment_id" UUID NOT NULL,
    "channel" "RefundChannel" NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "amount" DECIMAL(19,4) NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "reference" VARCHAR(100),
    "note" VARCHAR(500),
    "requested_by_id" UUID NOT NULL,
    "checked_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "payment_id" UUID NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "payload" JSONB NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_accounts_tenant_id_provider_key" ON "payment_accounts"("tenant_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "payments_reference_key" ON "payments"("reference");

-- CreateIndex
CREATE INDEX "payments_tenant_id_order_id_idx" ON "payments"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "payments_status_checked_at_idx" ON "payments"("status", "checked_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_id_key" ON "payments"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "refunds_tenant_id_order_id_idx" ON "refunds"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "refunds_tenant_id_order_payment_id_idx" ON "refunds"("tenant_id", "order_payment_id");

-- CreateIndex
CREATE INDEX "refunds_status_checked_at_idx" ON "refunds"("status", "checked_at");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_payment_id_payload_hash_key" ON "webhook_events"("payment_id", "payload_hash");

-- CreateIndex
CREATE UNIQUE INDEX "order_payments_payment_id_key" ON "order_payments"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_payments_tenant_id_id_key" ON "order_payments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "order_payments_tenant_id_payment_id_key" ON "order_payments"("tenant_id", "payment_id");

-- CreateIndex
CREATE INDEX "orders_payment_status_status_payment_due_at_idx" ON "orders"("payment_status", "status", "payment_due_at");

-- AddForeignKey
ALTER TABLE "order_payments" ADD CONSTRAINT "order_payments_tenant_id_payment_id_fkey" FOREIGN KEY ("tenant_id", "payment_id") REFERENCES "payments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_accounts" ADD CONSTRAINT "payment_accounts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_tenant_id_order_payment_id_fkey" FOREIGN KEY ("tenant_id", "order_payment_id") REFERENCES "order_payments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_tenant_id_payment_id_fkey" FOREIGN KEY ("tenant_id", "payment_id") REFERENCES "payments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ───────────── Existing orders ─────────────

-- Orders paid before this migration: what they received is in order_payments.
UPDATE "orders" o SET "paid_total" = p.amount
FROM (SELECT "order_id", sum("amount") AS amount FROM "order_payments" GROUP BY "order_id") p
WHERE p."order_id" = o."id";

-- ───────────── Hand-written constraints ─────────────

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_paid_chk" CHECK (
    "refunded_total" >= 0 AND "refunded_total" <= "paid_total"
  ),
  ADD CONSTRAINT "orders_payment_due_chk" CHECK (
    "payment_due_at" IS NULL OR "payment_method" <> 'CASH_ON_DELIVERY'
  );

-- Money comes from a staff member who took cash, or from an online payment.
ALTER TABLE "order_payments"
  ADD CONSTRAINT "order_payments_source_chk" CHECK (
    ("payment_id" IS NULL) = ("received_by_id" IS NOT NULL)
  );

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_chk" CHECK ("amount" > 0),
  -- Without the provider's transaction a payment could not be refunded or traced.
  ADD CONSTRAINT "payments_succeeded_chk" CHECK (
    "status" <> 'SUCCEEDED' OR "provider_transaction_id" IS NOT NULL
  );

-- Two open attempts would invite the customer to pay twice.
CREATE UNIQUE INDEX "payments_one_open_per_order_key" ON "payments"("order_id")
  WHERE "status" = 'PENDING';

ALTER TABLE "refunds"
  ADD CONSTRAINT "refunds_amount_chk" CHECK ("amount" > 0),
  ADD CONSTRAINT "refunds_completed_chk" CHECK (("status" = 'PENDING') = ("completed_at" IS NULL)),
  ADD CONSTRAINT "refunds_manual_chk" CHECK ("channel" <> 'MANUAL' OR "status" = 'SUCCEEDED');

CREATE TRIGGER webhook_events_append_only
  BEFORE UPDATE OR DELETE ON "webhook_events"
  FOR EACH ROW EXECUTE FUNCTION zylvexa_reject_mutation();
