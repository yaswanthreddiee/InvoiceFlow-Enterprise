ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "finalization_idempotency_key" VARCHAR(120);
CREATE UNIQUE INDEX IF NOT EXISTS "invoices_finalization_idempotency_key_key" ON "invoices"("finalization_idempotency_key");
