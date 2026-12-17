# Release Verification Checklist

Status legend: **PASS** (executed & verified), **FAIL**, **BLOCKED** (missing local/external infra or credentials), **NOT IMPLEMENTED**.

| Checklist Item | Status | Verification Evidence |
| :--- | :--- | :--- |
| Frontend/backend integration | **PASS** | Live Vite (`VITE_USE_MOCK_API=false`, port `5179`) + Express (`4010`) E2E Playwright run across all 4 roles (exit 0, 0 runtime errors) |
| Authentication | **PASS** | `authAndRbac.test.ts` (login, refresh rotation, logout revocation, password reset, signup disabled `403`) + browser login/logout E2E |
| Role and permission enforcement | **PASS** | All 4 roles (`COMPANY_ADMIN`, `TEMPLATE_MANAGER`, `ACCOUNTS_MANAGER`, `EMPLOYEE`) tested in `authAndRbac.test.ts`, `RoleNavigation.test.tsx`, & E2E `/admin/employees` -> `/access-denied` |
| Company settings | **PASS** | GSTIN/PAN/2MB logo validation implemented (`CompanySettingsPage.tsx`); company profile APIs integrated & loaded in live E2E |
| Employee management | **PASS** | `workflowsAndBackup.test.ts` Workflow A provisioned `EMP-QA-901`, updated role permissions, deactivated user triggering immediate `401` |
| Dynamic template builder | **PASS** | `TemplateBuilderPage.test.tsx` + live E2E Workflow B created, configured PDF mappings & rules, and published `E2E_EXPORT_V1` |
| Dynamic form generation | **PASS** | `DynamicFormRenderer.test.tsx` + live E2E conditional `enable_shipping` toggle, fixed repeater validation mismatch (`dynamicZodSchema.ts`) |
| Calculation engine | **PASS** | `calculation.test.ts` (4/4) & `workflowsAndBackup.test.ts` Decimal.js arithmetic, safe AST formula validation, debounced backend calc sync |
| GST validation scenarios | **PASS** | Verified intra-state CGST+SGST, inter-state IGST, tax-inclusive extraction, zero-tax exempt, negative discount & zero qty rejection |
| Invoice numbering | **PASS** | `templateInvoicePdfPayment.test.ts` concurrency-safe `FOR UPDATE` row locking generating unique `INV/2026-27/XXXX`; drafts do not consume numbers |
| Invoice lifecycle | **PASS** | Draft -> Finalize -> Immutable Snapshot (`trg_immutable_invoice_snapshots` DB trigger blocks SQL `UPDATE` + `409 IMMUTABLE_INVOICE` on API edit) + Cancel/Credit/Debit notes |
| PDF generation | **PASS** | `templateInvoicePdfPayment.test.ts`, `workflowsAndBackup.test.ts` (30-item multi-page `%PDF`), & browser E2E signed download (`68,815` bytes `%PDF`) |
| Customer management | **PASS** | `CustomersPage.tsx` GSTIN/PAN validation, archive/restore toggle, CRUD APIs & history verified in backend/frontend tests |
| Product management | **PASS** | `ProductsPage.tsx` & `/api/products` CRUD; backend omits restricted `costPrice` for non-privileged roles (`authAndRbac.test.ts`) |
| Payment management | **PASS** | Partial payment (`PAY/2026-27/0001`), atomic row lock balance update, overpayment validation & receipt generation tested (`PaymentsPage.tsx` + backend tests) |
| Reports | **PASS** | Live `/reports` Sales & GST Summary loaded in Chrome E2E; cancelled invoices verified excluded from sales turnover |
| Notifications | **PASS** | In-app notification persistence & UI tested; SMTP Share returns honest `503 SMTP_NOT_CONFIGURED` locally (live external SMTP **BLOCKED** by missing credentials) |
| Audit logs | **PASS** | `/admin/audit-logs` rendered live `DRAFT_CREATED`/`INVOICE_FINALIZED` events; secret leakage absence verified in `workflowsAndBackup.test.ts` |
| File storage | **PASS** *(Local)* / **BLOCKED** *(S3/MinIO runtime)* | `LOCAL_PRIVATE` magic-byte rejection (`422`) & HMAC signed downloads **PASS**; S3 AWS SDK provider built & linted, live MinIO/S3 runtime **BLOCKED** (no Docker/AWS creds) |
| Automated tests | **PASS** | Frontend Vitest `5/5` files (`11/11` tests), Backend Vitest `4/4` files (`13/13` tests), Live Chrome Playwright E2E `6/6` milestones |
| Security review | **PASS** | Auth, RBAC, Decimal arithmetic, AST sandbox, magic-byte upload checks, redaction, `env.ts` prod secret guard documented in `SECURITY_REVIEW.md` |
| Performance review | **PASS** | `React.lazy` route splitting (`index` 101.66 kB gzip, vendor chunks split), DB indexes, 250ms debounce, shared Chromium browser instance verified |
| Docker build | **BLOCKED** | `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`, `docker-compose.prod.yml` authored & path-aligned; `docker` daemon unavailable on host |
| Nginx configuration | **BLOCKED** | `infrastructure/nginx/nginx.conf` authored with proxy headers, 15m body limit, security headers, TLS template; runtime container & live TLS **BLOCKED** (no Docker/certs) |
| Environment validation | **PASS** | `backend/src/config/env.ts` fail-fast validation blocks `USE_EMBEDDED_PG=true`, default secrets, & missing S3 keys in `NODE_ENV=production` |
| Database migration | **PASS** *(PGlite + Schema)* / **BLOCKED** *(live pg_migrate)* | `0001_init_schema.sql` executed cleanly on PGlite PostgreSQL 16; `backend/prisma/migrations/0001_init_schema/migration.sql` validated via `prisma validate` |
| Backup and restore | **PASS** *(Embedded)* / **BLOCKED** *(CLI)* | Embedded PGlite `dumpDataDir` export/restore parity verified (`workflowsAndBackup.test.ts`); `pg_dump`/`pg_restore` scripts authored, host CLI **BLOCKED** (no `psql`) |
| Production deployment documentation | **PASS** | Complete 8-document `docs/release/*` suite + `.env.example` templates completed |
