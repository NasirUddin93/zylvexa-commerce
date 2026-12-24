-- CreateEnum
CREATE TYPE "Courier" AS ENUM ('STEADFAST', 'OTHER');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('BOOKING', 'BOOKED', 'IN_TRANSIT', 'PARTLY_DELIVERED', 'DELIVERED', 'RETURNED', 'CANCELLED', 'REFUSED');

-- CreateEnum
CREATE TYPE "OrderReturnStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OrderReturnReason" AS ENUM ('DAMAGED', 'WRONG_ITEM', 'NOT_AS_DESCRIBED', 'CHANGED_MIND', 'NOT_DELIVERED', 'OTHER');

-- AlterTable
ALTER TABLE "online_store_settings" ADD COLUMN     "return_days" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "order_return_id" UUID;

-- CreateTable
CREATE TABLE "delivery_zones" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "fee" DECIMAL(19,4) NOT NULL,
    "areas" VARCHAR(100)[],

    CONSTRAINT "delivery_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courier_accounts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "courier" "Courier" NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "secret_encrypted" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "courier_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "courier" "Courier" NOT NULL,
    "courier_name" VARCHAR(60) NOT NULL,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'BOOKING',
    "reference" VARCHAR(40) NOT NULL,
    "tracking_number" VARCHAR(100),
    "tracking_url" VARCHAR(500),
    "cod_amount" DECIMAL(19,4) NOT NULL,
    "courier_status" VARCHAR(60),
    "note" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "checked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipment_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "status" "ShipmentStatus" NOT NULL,
    "courier_status" VARCHAR(60),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_returns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "order_id" UUID NOT NULL,
    "status" "OrderReturnStatus" NOT NULL,
    "reason" "OrderReturnReason" NOT NULL,
    "note" VARCHAR(500),
    "reply" VARCHAR(500),
    "requested_by_id" UUID,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "received_by_id" UUID,
    "received_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "order_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_return_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_return_id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "restocked_quantity" INTEGER NOT NULL DEFAULT 0,
    "discarded_quantity" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "order_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_zones_tenant_id_name_key" ON "delivery_zones"("tenant_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "courier_accounts_tenant_id_courier_key" ON "courier_accounts"("tenant_id", "courier");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_reference_key" ON "shipments"("reference");

-- CreateIndex
CREATE INDEX "shipments_tenant_id_order_id_idx" ON "shipments"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "shipments_tenant_id_status_created_at_idx" ON "shipments"("tenant_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "shipments_courier_status_checked_at_idx" ON "shipments"("courier", "status", "checked_at");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_tenant_id_id_key" ON "shipments"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "shipment_events_tenant_id_shipment_id_idx" ON "shipment_events"("tenant_id", "shipment_id");

-- CreateIndex
CREATE INDEX "order_returns_tenant_id_order_id_idx" ON "order_returns"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "order_returns_tenant_id_status_created_at_idx" ON "order_returns"("tenant_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "order_returns_tenant_id_number_key" ON "order_returns"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "order_returns_tenant_id_id_key" ON "order_returns"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "order_return_items_tenant_id_order_item_id_idx" ON "order_return_items"("tenant_id", "order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_return_items_order_return_id_order_item_id_key" ON "order_return_items"("order_return_id", "order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_items_tenant_id_id_key" ON "order_items"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "online_store_settings"("tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_tenant_id_order_return_id_fkey" FOREIGN KEY ("tenant_id", "order_return_id") REFERENCES "order_returns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courier_accounts" ADD CONSTRAINT "courier_accounts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_tenant_id_shipment_id_fkey" FOREIGN KEY ("tenant_id", "shipment_id") REFERENCES "shipments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_returns" ADD CONSTRAINT "order_returns_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_return_items" ADD CONSTRAINT "order_return_items_tenant_id_order_return_id_fkey" FOREIGN KEY ("tenant_id", "order_return_id") REFERENCES "order_returns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_return_items" ADD CONSTRAINT "order_return_items_tenant_id_order_item_id_fkey" FOREIGN KEY ("tenant_id", "order_item_id") REFERENCES "order_items"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────────── Hand-written constraints ─────────────

ALTER TABLE "online_store_settings"
  ADD CONSTRAINT "online_store_settings_return_days_chk" CHECK ("return_days" BETWEEN 0 AND 365);

ALTER TABLE "delivery_zones"
  ADD CONSTRAINT "delivery_zones_fee_chk" CHECK ("fee" >= 0),
  ADD CONSTRAINT "delivery_zones_areas_chk" CHECK (cardinality("areas") > 0);

ALTER TABLE "shipments"
  ADD CONSTRAINT "shipments_cod_amount_chk" CHECK ("cod_amount" >= 0);

-- Two open parcels would send the goods twice.
CREATE UNIQUE INDEX "shipments_one_open_per_order_key" ON "shipments"("order_id")
  WHERE "status" IN ('BOOKING', 'BOOKED', 'IN_TRANSIT', 'PARTLY_DELIVERED');

CREATE TRIGGER shipment_events_append_only
  BEFORE UPDATE OR DELETE ON "shipment_events"
  FOR EACH ROW EXECUTE FUNCTION zylvexa_reject_mutation();

ALTER TABLE "order_returns"
  ADD CONSTRAINT "order_returns_received_chk" CHECK (("status" = 'RECEIVED') = ("received_at" IS NOT NULL));

ALTER TABLE "order_return_items"
  ADD CONSTRAINT "order_return_items_quantity_chk" CHECK (
    "quantity" > 0 AND "restocked_quantity" >= 0 AND "discarded_quantity" >= 0
    AND "restocked_quantity" + "discarded_quantity" <= "quantity"
  );
