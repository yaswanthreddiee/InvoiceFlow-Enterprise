# PostgreSQL Database Schema & Migrations

- **Prisma Schema:** [schema.prisma](file:///c:/Users/DELL/Downloads/invoiceApp/backend/prisma/schema.prisma)
- **SQL Migration:** [0001_init_schema.sql](file:///c:/Users/DELL/Downloads/invoiceApp/backend/src/db/migrations/0001_init_schema.sql)
- **Seed Script:** [seed.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/prisma/seed.ts)

## Key Tables Implemented
- **Identity & RBAC:** `roles`, `permissions`, `role_permissions`, `user_permissions`, `users`, `user_sessions`, `password_reset_tokens`
- **Company & Numbering:** `company_settings`, `invoice_sequences`
- **Dynamic Templates:** `template_categories`, `templates`, `template_versions`, `template_sections`, `template_fields`, `template_calculations`, `template_mappings`
- **Business Masters:** `customers`, `products` (all financial fields `NUMERIC(18,4)` / `NUMERIC(18,2)`)
- **Invoicing & Corrections:** `invoices`, `invoice_items`, `invoice_snapshots` (protected by PostgreSQL `BEFORE UPDATE OR DELETE` trigger `trg_immutable_invoice_snapshots`), `payments`, `credit_debit_notes`
- **Supporting:** `files`, `notifications`, `audit_logs`, `background_jobs`
