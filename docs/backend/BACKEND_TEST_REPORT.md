# Backend Test & Build Verification Report

**Executed In:** `backend/`  
**Node / npm:** `v26.15.0` / `npm 11.21.3`  
**Database Runtime in Tests:** Real PostgreSQL 16 (embedded `@electric-sql/pglite` WASM via Prisma `SqlDriverAdapterFactory`) executing `0001_init_schema.sql`  
**PDF Runtime in Tests:** Real Headless Chrome/Chromium via `playwright-core`

---

## 1. Commands Executed & Observed Outcomes

| Check | Command | Outcome | Notes |
|---|---|---|---|
| **TypeScript Check** | `npm run lint` (`tsc --noEmit`) | **PASS (Exit 0)** | Strict TypeScript (`NodeNext`, `strict: true`, `noUnusedLocals`, `noUnusedParameters`) |
| **Automated Test Suite** | `npm test` (`vitest run`) | **PASS (3/3 files, 9/9 tests)** | Executed in `12.53s` |
| **Production Build** | `npm run build` (`tsc -p tsconfig.json`) | **PASS (Exit 0)** | Emits compiled JS to `backend/dist/` |

---

## 2. Test Suite Coverage Details (`vitest run`)

1. `src/test/calculation.test.ts` (**4/4 passed**, 11ms):
   - Basic `qty * rate`, item discounts (`FIXED`, `PERCENT`), intra-state `CGST + SGST`.
   - Decimal precision (`0.1 + 0.2`), tax-inclusive pricing, invoice-level percentage discount, `IGST`.
   - Union Territory `CGST + UTGST` split and non-`INR` foreign currency domestic GST exclusion.
   - Invalid negative quantity rejection, Safe AST formula validation (rejecting `process.exit(1)`, `require()`, `eval()`), and Indian amount-in-words formatting.
2. `src/test/authAndRbac.test.ts` (**3/3 passed**, 4,706ms):
   - Blocks `POST /api/auth/register` (`403`), rejects invalid login (`401`), enforces auth (`401`).
   - Tests refresh-token rotation via `HttpOnly` cookie, logout session revocation (`401` on subsequent refresh), and forgot/reset password flow.
   - Verifies backend RBAC across all 4 roles (`COMPANY_ADMIN`, `TEMPLATE_MANAGER`, `ACCOUNTS_MANAGER`, `EMPLOYEE`), including stripping `products.costPrice` for `EMPLOYEE` and exposing it for `ACCOUNTS_MANAGER`.
3. `src/test/templateInvoicePdfPayment.test.ts` (**2/2 passed**, 10,112ms):
   - Creates, publishes, and retrieves form schema for a dynamic template with conditional `buyer_gstin` visibility.
   - Verifies conditional required validation on finalization (`422` when `BUSINESS` lacks `buyer_gstin`), successful finalization assigning `INV/2026-27/XXXX`, `409` immutability guard on editing issued invoices, PostgreSQL trigger rejection on `UPDATE invoice_snapshots`, and 4 concurrent `POST /finalize` calls producing 4 unique sequence numbers.
   - Generates real `%PDF` invoice and payment receipt binaries via headless Chromium (`playwright-core`), enforces `401` on unsigned file access, and verifies `200 %PDF` on HMAC-signed download URLs.
   - Tests over-outstanding payment rejection (`422`), partial & full payments (`PARTIALLY_PAID` -> `PAID`), payment reversal (`PARTIALLY_PAID`), and sales/GST reports.

---

## 3. Frontend Verification Summary (Post Backend Integration)
Executed in `frontend/` (`task-413`):
- `npm run lint` (`tsc --noEmit`): **PASS (Exit 0)**
- `npm test` (`vitest run`): **PASS (5/5 files, 11/11 tests)**
- `npm run build` (`tsc -b && vite build`): **PASS (Exit 0)**
