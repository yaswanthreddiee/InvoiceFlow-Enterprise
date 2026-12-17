# Tour Operator GST Tax Invoice — Neon PostgreSQL Restoration Report

**Date:** 2026-12-16  
**Project:** InvoiceFlow Enterprise (`Dynamic Invoice Generator & Business Management System`)  
**Neon Project / Database:** `nameless-tooth-59816874` / `neondb` (`public` schema)

---

## 1. Original Implementation Found

Inspection of the workspace and the attached original PDF (`INV/2026-27/0008` for Rahul Sharma) confirmed the complete Tour Operator template architecture already existed across:
- **Seed & Schema Definition:** [seed.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/prisma/seed.ts) (`TOUR_OPERATOR_GST_V1`, `TOUR_OPERATOR_BLOCKS`, `TOUR_REPEATER_COLS`) and [mockDb.ts](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/services/mockDb.ts).
- **Dynamic Form & Preview Components:** [DynamicFormRenderer.tsx](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/shared/components/DynamicFormRenderer.tsx) and [InvoiceDocumentPreview.tsx](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/shared/components/InvoiceDocumentPreview.tsx).
- **Calculation & PDF Generation Services:** [calculation.service.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/src/modules/calculations/calculation.service.ts) (`decimal.js`, CGST/SGST/IGST/UTGST, `amountToIndianWords`) and [pdf.service.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/src/modules/pdf/pdf.service.ts) (Chromium Playwright A4 PDF compiler).

---

## 2. Root Cause of Missing Template / Disconnected Workflow

1. **Frontend Running in Mock Mode:** [frontend/.env](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/.env) had `VITE_USE_MOCK_API=true`, causing all browser actions (Template Gallery, Customers, Invoices, Company Profile) to read/write browser `localStorage` (`invoiceflow_mock_db_v1`) instead of Express + Neon PostgreSQL. That is why the user's attached PDF showed `Apex Tech Solutions Private Limited` + `Rahul Sharma` + `INV/2026-27/0008` while Neon `invoices` had `0` rows.
2. **Placeholder Company Profile & Missing Tour Sample Records in Neon:** Neon `company_settings` still contained placeholder `Demo Company Private Limited` (`Sample Bank Ltd.`), and did not yet contain Tour Operator catalog services (`Hotel Accommodation`, `Local Sightseeing`, `Guided Transfers and Meals` at SAC `998552`, `5%` GST), customer `Rahul Sharma`, or a persistent Tour Operator draft.
3. **Draft PDF Snapshot Gap (`pdf.service.ts`):** Generating a PDF for a `DRAFT` invoice (before `finalize` creates an `InvoiceSnapshot`) fell back to an empty `{}` company snapshot (`CO Company`, `GSTIN: N/A`) and omitted `amountInWords`. Fixed to fall back to `companyService.getProfile()` and `amountToIndianWords()`.
4. **React 18 StrictMode Refresh Race (`authService.ts` & `CreateInvoicePage.tsx`):** On full-page reload in Vite dev (`StrictMode`), concurrent `refreshSession()` calls rotated and immediately revoked the refresh cookie; `CreateInvoicePage` also fired template/company/customer queries before `AuthContext` hydrated `user`. Fixed via shared `inflightSessionRefresh` coalescing and `enabled: Boolean(user)` query guards.

---

## 3. Database Connection & Schema Verification

- **Neon Endpoint:** `ep-still-morning-bi16gdd6.c-5.ap-southeast-1.aws.neon.tech:5432` (`neondb`)
- **Prisma Migration Status:** `prisma migrate status` confirmed `1 migration found in prisma/migrations`, `Database schema is up to date!`.
- **Resilience:** [prisma.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/src/db/prisma.ts) handles local router DNS refusal via automatic `8.8.8.8` / `1.1.1.1` + Neon `endpoint` SNI fallback and automatic transient query reconnect retries (`P1001`/`P1002`/`P1017`).

---

## 4. Template Restoration & Idempotent Persistence

Created [restoreTourOperator.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/prisma/restoreTourOperator.ts) (`npm run prisma:restore-tour` in `backend/`) which non-destructively and idempotently restores/verifies:
- **Company Settings (`company_settings`):** Updated placeholder `Demo Company` to `Apex Tech Solutions Private Limited` (`ICICI Bank Ltd.`, `XXXX-XXXX-4821`, `ICIC0000047`, `MG Road, Bengaluru`, `apextech.billing@icici`, `Vikram Deshmukh`) without overwriting customized profiles.
- **Template (`templates`):** `TOUR_OPERATOR_GST_V1` (`Tour Operator GST Tax Invoice`, status `PUBLISHED`, accent `#0B6E4F`, A4 portrait), id `46d82ece-3840-4bf7-b79b-50afa1dd1232`.
- **Template Version (`template_versions`):** Version `1` (`591283a1-6439-4b70-8b0c-9c9c67fc91f8`, status `PUBLISHED`) with 12 layout blocks (`HEADER`, `CUSTOMER_DETAILS`, `DYNAMIC_PANEL` Booking & Itinerary Summary, `PRODUCT_TABLE`, green `PAYMENT_DETAILS`, `TAX_SUMMARY`, `TERMS_AND_CONDITIONS`, `SIGNATURE_AREA`, `FOOTER`).
- **Template Sections & Fields (`template_sections`, `template_fields`):**
  1. *Booking & Itinerary Summary:* `package_name`, `booking_reference`, `travel_departure_date`, `return_date`, `number_of_guests`, `adults_count`, `has_children` (checkbox), conditional `children_count`.
  2. *Payment & GST Preferences:* `reconciliation_channel` (`CC`, `UPI`, `BANK_TRANSFER`, `CASH`, `GATEWAY`), `buyer_gstin` (optional).
  3. *Service Details (Repeater):* `items` with Tour Operator SAC `998552` and configurable GST rates (`0`, `5`, `12`, `18`, `28`, default `5%`).
- **Template Calculations & Mappings (`template_calculations`, `template_mappings`):** `GST_ENGINE` calculation (`RoundingMode: HALF_UP`) and 5 PDF element mappings.
- **Idempotency Check:** Executed `npm run prisma:restore-tour` twice consecutively: Run 1 reported `createdNewDraft: true`, Run 2 reported `createdNewDraft: false`; Neon template count remained `1` (`TOUR_OPERATOR_GST_V1`).

---

## 5. Sample Tour Operator Draft Created

Created in Neon PostgreSQL (`documentStatus: DRAFT`, `invoiceNumber: null`, `paymentStatus: UNPAID`, **not finalized**):
- **Draft ID:** `2339251a-302e-4070-b0f1-5cf8388a6799`
- **Customer (`customers`):** `Rahul Sharma` (`CUST-TOUR-RAHUL`, ID `7778de24-aa55-4e5c-bb66-375c4cd6dfc8`, Karnataka `29`, Phone `9876543210`, Email `rahul.sharma@example.com`, GSTIN `11OWOAV6661MQZI`)
- **Booking & Itinerary (`dynamic_field_values`):**
  - Package: `Kashmir Honeymoon Special`
  - Booking Reference: `KSH-2026-001`
  - Travel Departure: `2027-01-20`
  - Return Date: `2027-01-26`
  - Guests: Total `2`, Adults `2`, Children `0`
  - Reconciliation Channel: `UPI`
- **Service Line Items (`invoice_items`, SAC `998552`, `5%` Intra-State GST):**
  1. `Hotel Accommodation` — `₹15,000.00`
  2. `Local Sightseeing` — `₹5,000.00`
  3. `Guided Transfers and Meals` — `₹5,000.00`
- **Calculated Totals (Backend `calculationService`):**
  - Taxable Subtotal: `₹25,000.00`
  - CGST @ `2.5%`: `₹625.00`
  - SGST @ `2.5%`: `₹625.00`
  - Total Tax (`5%`): `₹1,250.00`
  - Grand Total (`INR`): `₹26,250.00`

*(Example sample PDF item `Thermal Billing Terminal Pro`, SAC `844332`, and `18%` tax were intentionally not used as Tour Operator template defaults.)*

---

## 6. Database Tables & Connected APIs

- **PostgreSQL Tables Used:** `company_settings`, `template_categories`, `templates`, `template_versions`, `template_sections`, `template_fields`, `template_calculations`, `template_mappings`, `customers`, `products`, `invoices`, `invoice_items`, `invoice_snapshots`, `invoice_sequences`, `payments`, `stored_files`, `audit_logs`.
- **Connected Frontend Config:** [frontend/.env](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/.env) set to `VITE_USE_MOCK_API=false` pointing to `http://localhost:4000/api` (with [frontend/.env.test](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/.env.test) keeping `VITE_USE_MOCK_API=true` for offline Vitest unit/component tests).
- **Verified APIs:** `POST /api/auth/login`, `POST /api/auth/refresh`, `GET /api/templates`, `GET /api/company`, `GET /api/customers`, `GET /api/products`, `GET /api/invoices`, `GET /api/invoices/:id`, `POST /api/templates/:id/calculate`, `GET /api/invoices/:id/pdf`, and signed `GET /api/files/:id/download?download=1`.

---

## 7. Automated & Post-Restart Verification Results

- **Backend (`backend/`):**
  - `npm run lint` (`tsc --noEmit`): passed (`0` errors).
  - `npm test` (`vitest run`): `5` files, `15/15` tests passed.
  - `npm run build`: succeeded.
- **Frontend (`frontend/`):**
  - `npm run lint` (`tsc --noEmit`): passed (`0` errors).
  - `npm test` (`vitest run`): `7` files, `14/14` tests passed.
  - `npm run build` (`tsc -b && vite build`): succeeded.
- **Full Restart & Live Playwright E2E (`http://localhost:5173` ↔ `http://localhost:4000` ↔ Neon):**
  - Restarted both backend and frontend servers cleanly after final code edits.
  - Verified Template Gallery displays **Tour Operator GST Tax Invoice** from Neon (`restored_template_gallery.png`).
  - Verified dynamic form renders Booking & Itinerary Summary + Service Details repeater (`restored_tour_form.png`).
  - Verified Rahul Sharma draft (`2339251a-302e-4070-b0f1-5cf8388a6799`) persists across restart and renders cleanly in Live Invoice Preview (`restored_tour_draft_preview.png`).
  - Verified PDF generation & local file download produces clean A4 portrait PDF `draft-2339251a-302e-4070-b0f1-5cf8388a6799.pdf` (`86,349` bytes, `%PDF` verified) with Company Header, Customer Details, Booking Summary, 3 Service Rows, Green Bank Settlement Panel, GST Breakdown, Grand Total, Amount in Words, Terms & Signature, and zero app headers/breadcrumbs (`restored_tour_draft.pdf`).
  - Zero browser console errors, zero page errors, zero HTTP 5xx errors.

---

## 8. Remaining Issues / Notes

- **Local Router DNS:** Windows router DNS (`192.168.29.1`) intermittently refuses `.neon.tech` lookups; the backend recovers transparently via `8.8.8.8` / `1.1.1.1` DNS fallback (`level: 40` startup warning). Setting Windows IPv4 DNS to `8.8.8.8` / `1.1.1.1` eliminates the warning.
- **SMTP Credentials:** `SMTP_ENABLED=false` by default in `backend/.env`; external email delivery requires SMTP credentials.
