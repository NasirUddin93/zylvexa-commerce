-- CreateEnum
CREATE TYPE "BillingInterval" AS ENUM ('MONTH', 'YEAR');

-- CreateEnum
CREATE TYPE "SubscriptionInvoiceKind" AS ENUM ('NEW', 'RENEWAL', 'UPGRADE');

-- CreateEnum
CREATE TYPE "SubscriptionInvoiceStatus" AS ENUM ('OPEN', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "SubscriptionPaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'REVIEW', 'FAILED');

-- CreateTable
CREATE TABLE "subscription_plans" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "position" INTEGER NOT NULL,
    "is_public" BOOLEAN NOT NULL DEFAULT true,
    "currency" CHAR(3) NOT NULL DEFAULT 'BDT',
    "monthly_price" DECIMAL(19,4) NOT NULL,
    "yearly_price" DECIMAL(19,4) NOT NULL,
    "max_branches" INTEGER,
    "max_users" INTEGER,
    "max_products" INTEGER,
    "max_domains" INTEGER,

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_subscriptions" (
    "tenant_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "interval" "BillingInterval" NOT NULL DEFAULT 'MONTH',
    "is_trial" BOOLEAN NOT NULL DEFAULT true,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "next_plan_id" UUID,
    "next_interval" "BillingInterval",
    "last_notice" VARCHAR(20),
    "billing_name" VARCHAR(160),
    "billing_phone" VARCHAR(30),
    "billing_address" VARCHAR(200),
    "billing_city" VARCHAR(100),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tenant_subscriptions_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "subscription_invoices" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "kind" "SubscriptionInvoiceKind" NOT NULL,
    "status" "SubscriptionInvoiceStatus" NOT NULL DEFAULT 'OPEN',
    "plan_id" UUID NOT NULL,
    "plan_name" VARCHAR(60) NOT NULL,
    "interval" "BillingInterval" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "price" DECIMAL(19,4) NOT NULL,
    "credit" DECIMAL(19,4) NOT NULL DEFAULT 0,
    "total" DECIMAL(19,4) NOT NULL,
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "period_start" TIMESTAMPTZ(3),
    "period_end" TIMESTAMPTZ(3),
    "paid_at" TIMESTAMPTZ(3),
    "billed_to" VARCHAR(600),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "provider" "PaymentProvider",
    "is_live" BOOLEAN NOT NULL DEFAULT true,
    "merchant_id" VARCHAR(100),
    "reference" VARCHAR(100) NOT NULL,
    "status" "SubscriptionPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amount" DECIMAL(19,4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "redirect_url" VARCHAR(1000),
    "provider_transaction_id" VARCHAR(100),
    "channel" VARCHAR(100),
    "note" VARCHAR(500),
    "checked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_code_key" ON "subscription_plans"("code");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_position_key" ON "subscription_plans"("position");

-- CreateIndex
CREATE INDEX "tenant_subscriptions_period_end_idx" ON "tenant_subscriptions"("period_end");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_invoices_number_key" ON "subscription_invoices"("number");

-- CreateIndex
CREATE INDEX "subscription_invoices_status_due_at_idx" ON "subscription_invoices"("status", "due_at");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_invoices_tenant_id_id_key" ON "subscription_invoices"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payments_reference_key" ON "subscription_payments"("reference");

-- CreateIndex
CREATE INDEX "subscription_payments_tenant_id_invoice_id_idx" ON "subscription_payments"("tenant_id", "invoice_id");

-- CreateIndex
CREATE INDEX "subscription_payments_status_created_at_idx" ON "subscription_payments"("status", "created_at");

-- AddForeignKey
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_next_plan_id_fkey" FOREIGN KEY ("next_plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant_subscriptions"("tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "subscription_invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ───────────── Rules that Prisma cannot express ─────────────

CREATE UNIQUE INDEX "subscription_invoices_one_open_key"
  ON "subscription_invoices"("tenant_id") WHERE "status" = 'OPEN';

CREATE UNIQUE INDEX "subscription_payments_one_pending_key"
  ON "subscription_payments"("invoice_id") WHERE "status" = 'PENDING';

ALTER TABLE "subscription_plans"
  ADD CONSTRAINT "subscription_plans_prices_chk" CHECK ("monthly_price" > 0 AND "yearly_price" > 0);

ALTER TABLE "tenant_subscriptions"
  ADD CONSTRAINT "tenant_subscriptions_next_chk" CHECK (("next_plan_id" IS NULL) = ("next_interval" IS NULL));

ALTER TABLE "subscription_invoices"
  ADD CONSTRAINT "subscription_invoices_amounts_chk" CHECK (
    "credit" >= 0 AND "total" > 0 AND "total" = "price" - "credit"
  ),
  ADD CONSTRAINT "subscription_invoices_paid_chk" CHECK (
    ("status" = 'PAID') = ("paid_at" IS NOT NULL AND "period_start" IS NOT NULL AND "period_end" IS NOT NULL)
  );

-- ───────────── Plans ─────────────
-- Prices can be changed later with UPDATE. Invoices keep the price they were made with.

INSERT INTO "subscription_plans"
  ("id", "code", "name", "position", "monthly_price", "yearly_price", "max_branches", "max_users", "max_products", "max_domains")
VALUES
  (gen_random_uuid(), 'STARTER', 'Starter', 1, 990, 9900, 1, 3, 200, 0),
  (gen_random_uuid(), 'GROWTH', 'Growth', 2, 2490, 24900, 3, 10, 2000, 1),
  (gen_random_uuid(), 'BUSINESS', 'Business', 3, 5990, 59900, NULL, NULL, NULL, NULL);

-- Businesses that exist already get the same trial as new ones, from now on.

INSERT INTO "tenant_subscriptions" ("tenant_id", "plan_id", "period_end", "updated_at")
SELECT t."id", p."id", now() + interval '14 days', now()
FROM "tenants" t CROSS JOIN "subscription_plans" p
WHERE p."code" = 'BUSINESS';
