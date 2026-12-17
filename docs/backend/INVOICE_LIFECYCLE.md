# Invoice Lifecycle, Numbering & Immutability

Implemented in [invoice.service.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/src/modules/invoices/invoice.service.ts).

1. **Drafts (`DRAFT`):** Saved with `invoice_number = NULL`; editable by creator or `invoices:read_all` users.
2. **Finalization (`POST /api/invoices/:id/finalize`):**
   - Runs strict conditional & dynamic validation (`dynamicFormService.validateDynamicInput(..., 'FINAL')`).
   - Recomputes authoritative totals via `calculationService.calculate()`.
   - Executes inside a PostgreSQL transaction acquiring `SELECT ... FOR UPDATE` on `invoice_sequences` to generate unique sequential numbers (`INV/2026-27/0001`).
   - Writes an immutable row to `invoice_snapshots` (protected by PostgreSQL trigger `prevent_snapshot_mutation`).
3. **Immutability & Corrections:**
   - `PUT /api/invoices/:id` rejects non-draft invoices with `409 IMMUTABLE_INVOICE`.
   - Post-issuance adjustments use `POST /api/invoices/:id/cancel` (with mandatory reason) or `POST /api/invoices/:id/credit-notes` & `/debit-notes`.
