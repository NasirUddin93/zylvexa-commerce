-- Any business may claim a domain, but only one can have it verified. Before, a claim that was never
-- verified kept the real owner of the domain out.
DROP INDEX "tenant_domains_domain_key";
DROP INDEX "tenant_domains_tenant_id_idx";
CREATE UNIQUE INDEX "tenant_domains_tenant_id_domain_key" ON "tenant_domains"("tenant_id", "domain");
CREATE INDEX "tenant_domains_domain_idx" ON "tenant_domains"("domain");
CREATE UNIQUE INDEX "tenant_domains_verified_domain_key" ON "tenant_domains"("domain") WHERE "verified_at" IS NOT NULL;

-- For the limits on emails and invitations
CREATE INDEX "invitations_email_created_at_idx" ON "invitations"("email", "created_at");
CREATE INDEX "invitations_invited_by_id_created_at_idx" ON "invitations"("invited_by_id", "created_at");
CREATE INDEX "notification_logs_recipient_template_created_at_idx" ON "notification_logs"("recipient", "template", "created_at");
