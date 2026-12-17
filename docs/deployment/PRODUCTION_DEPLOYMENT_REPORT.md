# InvoiceFlow Enterprise — Live Production Deployment Report

**Status:** **DEPLOYED LIVE & VERIFIED** ($0 Unpaid Hobby / Free Tier Architecture)
**Production URL:** `https://invoiceflow-enterprise.vercel.app`
**Latest Deployment ID:** `dpl_CNJvHt1GpvbatR1FytF3SVEmboMd` (`READY`, GitHub `main` commit `2627b17`)

---

## 1. Live Production Endpoints & Infrastructure

| Component | Service / Provider | Live URL / Identifier | Verified Status |
| :--- | :--- | :--- | :--- |
| **GitHub Repository** | GitHub (`main`) | `https://github.com/yaswanthreddiee/InvoiceFlow-Enterprise` | Pushed cleanly; `.env*`, `node_modules/`, `.pgdata/`, `storage-private/` excluded |
| **Frontend Hosting** | Vercel Services (`vite`) | `https://invoiceflow-enterprise.vercel.app` | HTTP `200` on `/` & nested SPA routes (`/invoices/create`, reload verified) |
| **Backend API Hosting** | Vercel Services (`container` — `backend/Dockerfile.vercel`) | `https://invoiceflow-enterprise.vercel.app/api` | Express + Chromium + OpenSSL 3 (`debian-openssl-3.0.x`), `NODE_ENV=production` |
| **Backend Health (Live)** | Express `/health/live` | `https://invoiceflow-enterprise.vercel.app/health/live` | `{"status":"ok","service":"invoice-app-backend"}` |
| **Backend Health (Ready)** | Express `/health/ready` | `https://invoiceflow-enterprise.vercel.app/health/ready` | `{"status":"ready","database":"external-postgres","storageProvider":"S3","smtpConfigured":false,"whatsappEnabled":false}` |
| **Database** | Neon PostgreSQL 18 (`invoicegen`) | Project `nameless-tooth-59816874` / Branch `br-tiny-term-bi0dcc2c` | Connected (`customers=5`, `templates=4`, `invoices=5`, `payments=1`), zero data loss |
| **Private File Storage** | Neon Object Storage (S3-compatible) | Bucket `uploads` (`private`, `ap-southeast-1`) | Verified live S3 upload & signed proxy download (`63,378` byte `%PDF`) |

---

## 2. Architecture Summary (100% Unpaid Plan)

```text
User Browser (HTTPS)
   │
   ▼  Same-Origin Routing (Zero CORS / Zero Cross-Site Cookie Blocks)
Vercel Services (vercel.json — Hobby $0 Plan)
   ├── /*             ──► frontend/ (React 18 + Vite + MUI 6 Static SPA)
   └── /api/* & /health/* ──► backend/Dockerfile.vercel (Node 20 + Chromium + Prisma)
                                ├──► Neon PostgreSQL (nameless-tooth-59816874)
                                └──► Neon Private S3 Bucket ("uploads")
```

### Root Causes Diagnosed & Fixed During Live Deployment
1. **Prisma Linux OpenSSL Runtime (`dpl_6eqMTd9p7ucMb2sThZg3umsD74YC` -> fixed in `784f9a5`):** Vercel's Debian Bookworm container requires `debian-openssl-3.0.x`. Added `binaryTargets = ["native", "debian-openssl-3.0.x"]` in `backend/prisma/schema.prisma` and installed `openssl` in `backend/Dockerfile.vercel`.
2. **ISP DNS / S3 CORS on Presigned URLs (`dpl_7tC9TosJwqxQaqFKZcnCPkjACeKw` -> fixed in `2627b17`):** Updated `fileService.buildSignedDownloadPath()` in `backend/src/modules/files/file.service.ts` to stream private S3 objects through the HMAC-signed `/api/files/:id/download?token=...` endpoint rather than exposing `*.storage...neon.tech` URLs directly to client browsers.

---

## 3. Environment Variables Configured (Vercel Project `prj_8m1sZIXTN0B5Ek80bbSEWE8MbHfG`)

- **Frontend:** `VITE_API_BASE_URL=/api`, `VITE_USE_MOCK_API=false`, `VITE_APP_NAME=InvoiceFlow Enterprise`, `VITE_GOOGLE_OAUTH_ENABLED=false`
- **Backend Core:** `NODE_ENV=production`, `USE_EMBEDDED_PG=false`, `PUBLIC_SIGNUP_ENABLED=false`, `CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`
- **Database & Private S3 Storage:** `DATABASE_URL` (secret), `STORAGE_PROVIDER=S3`, `S3_BUCKET=uploads`, `S3_REGION=ap-southeast-1`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID` (secret), `S3_SECRET_ACCESS_KEY` (secret), `S3_FORCE_PATH_STYLE=true`
- **Security Secrets (unique random 32-byte/64-hex secrets):** `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `FILE_SIGNING_SECRET`, `FIELD_ENCRYPTION_KEY`
- **Optional Email:** `SMTP_ENABLED=false` *(ready for external SMTP variables whenever email delivery is enabled)*

---

## 4. Live Production Test Results

Verified directly against `https://invoiceflow-enterprise.vercel.app`:

1. **Homepage & Nested SPA Routing:** `/` and `/invoices/create` both serve HTTP `200`; Playwright browser reload on `/invoices/new?templateId=...` passes with `0` page errors.
2. **All 4 User Roles Login:**
   - `COMPANY_ADMIN` (`admin@apextech.in`) -> `200 OK` (30 permissions)
   - `TEMPLATE_MANAGER` (`templates@apextech.in`) -> `200 OK` (5 permissions)
   - `ACCOUNTS_MANAGER` (`accounts@apextech.in`) -> `200 OK` (21 permissions)
   - `EMPLOYEE` (`operator@apextech.in`) -> `200 OK` (13 permissions)
3. **Backend RBAC Enforcement:** `EMPLOYEE` calling `/api/audit-logs` rejected with `403`; `COMPANY_ADMIN` retrieved `55` audit log entries (`200 OK`).
4. **Neon Data Persistence:** Confirmed existing `Tour Operator GST Tax Invoice` (v1), `5` customers, `5` invoices, and `1` payment intact.
5. **Tour Operator Form & GST Engine (Live UI + `/api/templates/:id/calculate`):**
   - Selected `+ Enter Custom Name` (`Live Vercel Test Guest`), Place of Supply `27 — Maharashtra`, `GST Inclusive`, entered `50000` -> rendered `Taxable Subtotal: ₹47,619.05`, `IGST: ₹2,380.95`, `Grand Total: ₹50,000.00`.
   - Verified GST-exclusive intra-state CGST + SGST calculation (`₹10,000` @ 5% -> `CGST ₹250.00`, `SGST ₹250.00`, `Grand Total ₹10,500.00`).
6. **Chromium PDF Generation & Private Neon S3 Storage:**
   - Generated PDF on existing issued invoice via `GET /api/invoices/:id/pdf` -> stored `invoice/da82ac0d-5e4f-4566-a7ba-409f4710b25b/e545792d-efad-4f16-a0d0-c6d3e454467a.pdf` (`63,378` bytes) in Neon S3 bucket `uploads` and downloaded verified `%PDF` binary via `/api/files/:id/download?token=...`.

---

## 5. Remaining Optional Actions

1. **External SMTP (Optional):** Email sharing via SMTP currently returns an honest `503 SMTP_NOT_CONFIGURED` until real SMTP credentials (`SMTP_ENABLED=true`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) are added in Vercel Project Environment Variables.
2. **Legacy Seed Passwords:** Change default passwords for seeded employee accounts from the Admin UI before onboarding real company users.
3. **Hobby Idle Cold Start Note:** Vercel Services containers scale to zero after ~5 minutes of inactivity; the first API request after idle wakes the container in a few seconds automatically.
