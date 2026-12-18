CREATE INDEX IF NOT EXISTS "idx_templates_deleted_status_updated" ON "templates"("deleted_at", "status", "updated_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_invoices_created_at_desc" ON "invoices"("created_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_invoices_doc_status_date" ON "invoices"("document_status", "invoice_date");
CREATE INDEX IF NOT EXISTS "idx_invoices_template_id" ON "invoices"("template_id");
CREATE INDEX IF NOT EXISTS "idx_payments_status_date" ON "payments"("status", "payment_date");
CREATE INDEX IF NOT EXISTS "idx_notifications_user_created_desc" ON "notifications"("user_id", "created_at" DESC);
