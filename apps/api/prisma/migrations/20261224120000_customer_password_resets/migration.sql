-- CreateTable
CREATE TABLE "customer_password_resets" (
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_password_resets_pkey" PRIMARY KEY ("tenant_id","customer_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_password_resets_token_hash_key" ON "customer_password_resets"("token_hash");

-- AddForeignKey
ALTER TABLE "customer_password_resets" ADD CONSTRAINT "customer_password_resets_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
