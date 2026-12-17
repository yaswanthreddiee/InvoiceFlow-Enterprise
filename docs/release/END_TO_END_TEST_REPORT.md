# End-to-End Test Report

## 1. Automated Unit & Integration Test Execution (Post-Final-Edit)

### Frontend (`frontend/`)
- **Command:** `npm run lint` (`tsc --noEmit`) — **PASS** (Exit 0)
- **Command:** `npm test` (`vitest run`) — **PASS** (Duration: `17.32s`)
  - `src/test/safeFormulaEvaluator.test.ts` — 5/5 passed (`11ms`)
  - `src/test/conditionEvaluator.test.ts` — 2/2 passed (`4ms`)
  - `src/test/TemplateBuilderPage.test.tsx` — 1/1 passed (`2623ms`)
  - `src/test/DynamicFormRenderer.test.tsx` — 1/1 passed (`7081ms`)
  - `src/test/RoleNavigation.test.tsx` — 2/2 passed (`2313ms`)
  - **Total:** **5 test files passed, 11/11 tests passed**
- **Command:** `npm run build` (`tsc -b && vite build`) — **PASS** (`18.23s`, Exit 0)

### Backend (`backend/`)
- **Command:** `npm run lint` (`tsc --noEmit`) — **PASS** (Exit 0)
- **Command:** `npm test` (`vitest run`) — **PASS** (Duration: `16.69s`)
  - `src/test/calculation.test.ts` — 4/4 passed (`13ms`): Decimal precision (`0.1 + 0.2`), intra-state CGST+SGST vs inter-state IGST vs tax-inclusive extraction, zero/invalid inputs, amount-in-words, and safe formula evaluation (rejecting arbitrary code like `process.exit(1)`).
  - `src/test/authAndRbac.test.ts` — 3/3 passed (`6706ms`): Disabled public signup (`403`), refresh token rotation & reuse detection, logout revocation, password reset, strict RBAC across all 4 roles, and restricted `costPrice` omission.
  - `src/test/templateInvoicePdfPayment.test.ts` — 2/2 passed (`11841ms`): Draft/publish/version preservation, conditional required field validation (`422` when `buyer_gstin` omitted under Business), concurrent numbering (`INV/2026-27/XXXX`), immutable snapshot PostgreSQL trigger enforcement, Chromium `%PDF` generation, and payment settlement.
  - `src/test/workflowsAndBackup.test.ts` — 4/4 passed (`13159ms`):
    1. **Workflow A:** Admin creates employee (`EMP-QA-901`), updates role permissions, deactivates user causing immediate `401` session revocation.
    2. **Financial Edge Cases:** Zero-quantity (`ValidationError`), negative discount rejection, zero-tax GST-exempt calculation, half-up rounding verification.
    3. **Security & Multi-Page PDF:** Disguised non-PDF file rejected (`422` magic-byte verification), 30-item long-description multi-page Chromium PDF generated & verified, unconfigured SMTP share returns honest `503 SMTP_NOT_CONFIGURED`, audit log redaction confirmed (no passwords or JWT secrets).
    4. **Database Backup & Restore (`PGlite` tarball):** Full PostgreSQL `dumpDataDir` export and clean restore into an independent database instance verifying invoice & row parity.
  - **Total:** **4 test files passed, 13/13 tests passed**
- **Command:** `npm run build` — **PASS** (Exit 0)

---

## 2. Live Full-Stack Headless Chrome Playwright E2E Verification

- **Execution Environment:** Real built Express server (`dist/backend/src/server.js`, port `4010`, embedded PostgreSQL 16 WASM seeded with demo accounts) + real Vite server (`port 5179`, `VITE_USE_MOCK_API=false`, `VITE_API_BASE_URL=http://localhost:4010/api`), driven by `playwright-core` launching headless Google Chrome (`1280x800` desktop & `375x812` mobile).
- **Duration:** `54s` | **Exit Code:** `0`
- **Browser Health Telemetry:**
  - Uncaught page errors: `0`
  - Unwanted `>= 500` responses: `0`
  - Unexpected `403` / `404` responses: `0`
  - Runtime console errors during authenticated workflows: `0` (intentional `503` verified during SMTP-disabled Share UI check)

### Verified End-to-End Business Workflows

| Workflow / Role | Steps Executed in Chrome UI | Verified Result |
| :--- | :--- | :--- |
| **Role 4: Employee / Invoice Operator (`operator@apextech.in`)** | Logged in -> verified admin links hidden -> navigated directly to `/admin/employees` -> verified `/access-denied` redirect -> opened `/invoices/new` -> chose `Standard B2B GST Tax Invoice` -> toggled `Ship to a different address` conditional rule -> entered line item -> saved draft -> hard reloaded `/invoices/:id/edit` -> finalized -> opened `/invoices/:id/preview` -> clicked `Download / Generate PDF` -> clicked `Share` -> `Send via Email` | **PASS** — Draft persisted in DB across reload; finalized as `INV/2026-27/0002`; signed download served real `68,815`-byte `%PDF`; Share showed real `503` error alert cleanly |
| **Role 2: Template Manager (`templates@apextech.in`)** | Logged in -> navigated to `/templates/builder/new` -> configured `E2E Export Logistics Invoice` (`E2E_EXPORT_V1`) -> verified `Sections & Field Builder`, `Conditional Logic & Repeater`, `Calculations & Safe Formulas`, and `PDF Element Mappings` tabs -> clicked `Publish Template` -> verified on `/templates` gallery | **PASS** — Zero `403` errors; published template listed |
| **Role 3: Accounts Manager (`accounts@apextech.in`)** | Logged in -> opened `/payments` -> recorded partial payment `1000` (`UTR-E2E-001`) -> observed toast `Recorded PAY/2026-27/0001` -> navigated to `/reports` -> viewed `Total Sales Value` -> switched to `GST Summary` tab | **PASS** — Partial payment persisted & reports rendered from live backend |
| **Role 1: Company Admin (`admin@apextech.in`) + Responsive Check** | Logged in -> opened `/admin/audit-logs` (`DRAFT_CREATED`/`INVOICE_FINALIZED` visible) -> opened `/admin/employees` (`operator@apextech.in` listed) -> opened `/admin/company` -> resized viewport to `1280x800` and `375x812` on `/dashboard` verifying `scrollWidth <= innerWidth` | **PASS** — Audit entries & admin controls rendered; zero horizontal overflow on desktop and mobile |

---

## 3. Infrastructure & Environment-Blocked Verification

- **Docker Compose (`docker-compose.yml`, `docker-compose.prod.yml`) & `nginx.conf`:** Docker Engine is not installed on the verification host, so container builds, live Nginx routing, MinIO S3 uploads, and Mailpit SMTP delivery could not be runtime-tested locally.
- **`pg_dump` / `pg_restore` Shell Scripts (`infrastructure/scripts/`):** PostgreSQL CLI tools (`psql`, `pg_dump`, `pg_restore`) are not installed on the verification host; script syntax was reviewed and PGlite data-directory backup/restore was automated and verified instead.
- **External Production Services:** Live AWS S3 / GCS buckets, production SMTP credentials, WhatsApp Business API credentials, and SSL/TLS certificates are external prerequisites not provisioned in this local environment.
