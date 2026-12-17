# InvoiceFlow Enterprise — Production Deployment Readiness & Execution Report

**Status:** Production Code & Configuration Prepared — **Awaiting User Approval / Account Actions for Live Push, Bucket Setup, Render Deploy & Vercel Deploy**
**Database Target:** Neon PostgreSQL (`invoicegen`, Project ID: `nameless-tooth-59816874`, Region: `aws-ap-southeast-1`, Postgres 18)

---

## 1. Architecture Selected & Rationale (Phase 2)

```text
User Browser (HTTPS)
   │
   ▼
Vercel (Frontend SPA: Vite React + TS -> frontend/dist + SPA rewrite)
   │  API calls via VITE_API_BASE_URL=https://<backend-domain>/api
   │  Cross-site JWT + HttpOnly refreshToken cookie (SameSite=None; Secure)
   ▼
Render Docker Web Service (backend/Dockerfile -> Node 20 + Chromium + Prisma)
   ├──► Neon PostgreSQL (nameless-tooth-59816874 / neondb?sslmode=require)
   ├──► Private Object Storage (STORAGE_PROVIDER=S3 -> Cloudflare R2 / AWS S3 / Neon Object Storage)
   └──► External SMTP (Nodemailer -> optional Gmail/Brevo/Resend SMTP)
```

### Why Express Backend Uses Docker (Render / Railway) Instead of Vercel Serverless Functions
- `backend/src/modules/pdf/pdf.service.ts` runs headless Chromium via `playwright-core` with `fonts-noto-core` / `fonts-noto-extra` (for Devanagari, Telugu, and `₹` glyph rendering), exceeding Vercel Serverless Function bundle limits (`250 MB`) and causing cold-start/timeout failures on multi-page A4 PDFs.
- `backend/src/server.ts` already manages a long-lived HTTP server, browser singleton, Prisma pool + Neon DNS fallback (`backend/src/db/prisma.ts`), and graceful shutdown.
- `backend/Dockerfile` already builds `shared/` + `backend/`, installs Chromium + Unicode fonts, runs `npx prisma migrate deploy`, and starts `node dist/backend/src/server.js`.

---

## 2. Production-Readiness Changes Applied in Workspace

| File | Change Made | Why Required |
| :--- | :--- | :--- |
| `frontend/vercel.json` *(new)* | Vite build config, `dist` output, `/(.*) -> /index.html` SPA rewrite, security headers | Prevents 404 on browser refresh for nested routes (`/invoices/create`, `/invoices/:id/preview`, `/roles-permissions`). |
| `frontend/.env.example` | Documented `VITE_API_BASE_URL` & `VITE_USE_MOCK_API=false` | Ensures production builds never target `localhost:4000` or mock data. |
| `backend/src/app.ts` | Added `app.set('trust proxy', 1)` + merged `FRONTEND_URL` into `CORS_ORIGIN` allowlist (trimmed) | Required behind Render/Railway reverse proxies for `express-rate-limit` client IPs and cross-origin CORS. |
| `backend/src/modules/auth/auth.routes.ts` | Set `sameSite: 'none'` & `secure: true` on `refreshToken` cookie & `clearCookie` when `NODE_ENV=production` | Required so Vercel frontend receives/sends HttpOnly refresh cookies cleanly across different HTTPS origins. |
| `backend/src/config/env.ts` | Added `FRONTEND_URL`, `SMTP_PASSWORD` alias, and standard `AWS_*` fallbacks (`AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`) | Prevents env var naming mismatches across Render, Neon Storage, R2, S3, and SMTP providers. |
| `backend/src/modules/files/file.service.ts` | Removed `ACL: 'private'` from `PutObjectCommand` | Cloudflare R2, Neon Object Storage, and modern S3 (`BucketOwnerEnforced`) reject canned ACL headers on private uploads. |
| `.gitignore` | Added `backend/storage-private/`, `storage-private/`, `backend/.pgdata/`, `.pgdata/`, `.test-storage*/` | Prevents leaking local private PDFs, local DB dumps, or uploaded files to GitHub. |
| `render.yaml` *(new)* | Render Docker Blueprint referencing `./backend/Dockerfile` + `/health/live` + secret placeholders (`sync: false`) | Enables reproducible one-click backend container deployment without secrets in Git. |

---

## 3. Neon Database & File Storage Verification (Current State)

Read-only inspection of Neon `nameless-tooth-59816874` (`neondb`) confirmed:
- `templates`: `4` rows (including **Tour Operator GST Tax Invoice**)
- `customers`: `5` rows
- `invoices`: `5` rows
- `payments`: `1` row
- `files`: `6` rows (`storage_provider = LOCAL_PRIVATE`)
- `_prisma_migrations`: records `0001_init_schema` (`2026-12-15T11:55:44.845Z`). Migration `0002_custom_customer` (`ALTER TABLE invoices ALTER COLUMN customer_id DROP NOT NULL; ALTER TABLE invoices ADD COLUMN IF NOT EXISTS custom_customer JSONB;`) is already live in PostgreSQL and idempotent when `npx prisma migrate deploy` runs at container startup.
- **Company Logo & Digital Signature:** Stored inside `company_settings` in PostgreSQL (`logoDataUrl`, `signatureDataUrl`), so they persist automatically on Neon without local disk dependency.
- **Legacy Local PDFs:** Issued invoices whose local `LOCAL_PRIVATE` file is not present in cloud S3 storage regenerate automatically from their immutable `InvoiceSnapshot` via `pdfService.generateAndStoreInvoicePdf()` and store cleanly into S3.

---

## 4. Environment Variable Checklist

### Frontend (Vercel -> Project Settings -> Environment Variables)
| Variable | Value |
| :--- | :--- |
| `VITE_APP_NAME` | `InvoiceFlow Enterprise` |
| `VITE_API_BASE_URL` | `https://<YOUR-RENDER-BACKEND>.onrender.com/api` |
| `VITE_USE_MOCK_API` | `false` |
| `VITE_GOOGLE_OAUTH_ENABLED` | `false` |

### Backend (Render / Railway Environment Variables — NEVER commit to GitHub)
| Variable | Required Value / Notes |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `PORT` | `4000` |
| `USE_EMBEDDED_PG` | `false` |
| `PUBLIC_SIGNUP_ENABLED` | `false` |
| `DATABASE_URL` | Your Neon PostgreSQL connection string (`postgresql://...?sslmode=require`) |
| `FRONTEND_URL` | `https://<YOUR-VERCEL-APP>.vercel.app` |
| `CORS_ORIGIN` | `https://<YOUR-VERCEL-APP>.vercel.app` |
| `JWT_ACCESS_SECRET` | Strong random 32+ char secret (never dev default) |
| `JWT_REFRESH_SECRET` | Strong random 32+ char secret (different from access secret) |
| `FILE_SIGNING_SECRET` | Strong random 32+ char secret |
| `FIELD_ENCRYPTION_KEY` | **64-character hex string** (`openssl rand -hex 32`) — do not use `012345...` |
| `STORAGE_PROVIDER` | `S3` |
| `S3_BUCKET` | Private bucket name (R2 / AWS S3 / Neon Object Storage) |
| `S3_REGION` | `auto` (R2) or `ap-southeast-1` (Neon/S3) or your bucket region |
| `S3_ENDPOINT` | S3-compatible endpoint URL (for R2: `https://<accountid>.r2.cloudflarestorage.com`) |
| `S3_ACCESS_KEY_ID` | Bucket access key ID |
| `S3_SECRET_ACCESS_KEY` | Bucket secret access key |
| `S3_FORCE_PATH_STYLE` | `true` (R2 / Neon Storage / MinIO) or `false` (AWS S3 standard) |
| `SMTP_ENABLED` | `false` (or `true` when external SMTP credentials are added) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Configure for Gmail App Password (`smtp.gmail.com:465`, `SMTP_SECURE=true`), Brevo (`smtp-relay.brevo.com:587`), or Resend (`smtp.resend.com:465`) |

---

## 5. Step-by-Step Deployment Guide (English + తెలుగు)

### Step A: Install Git & Push Safely to GitHub
*(తెలుగు: ముందుగా Git ఇన్‌స్టాల్ చేసి, .env లాంటి secret ఫైల్స్ వెళ్ళకుండా చూసి GitHub లోకి కోడ్ push చేయండి.)*
1. Install **Git for Windows** (`https://git-scm.com/download/win`) if not yet installed, and create a **Private GitHub repository**.
2. Open PowerShell inside `c:\Users\DELL\Downloads\invoiceApp` and run:
   ```powershell
   git init
   git status
   ```
3. **Verify secrets are ignored:** Confirm `backend/.env`, `frontend/.env`, `.env.local`, `node_modules/`, `backend/storage-private/`, and `backend/.pgdata/` do **NOT** appear in `git status`.
4. Commit and push (after reviewing `git diff --cached`):
   ```powershell
   git add .
   git commit -m "Prepare InvoiceFlow Enterprise for production deployment"
   git branch -M main
   git remote add origin https://github.com/<YOUR-USERNAME>/<YOUR-REPO>.git
   git push -u origin main
   ```

### Step B: Create Private S3/R2 Storage Bucket
*(తెలుగు: PDFలు మరియు upload ఫైల్స్ సురక్షితంగా దాచడానికి Private Bucket create చేయండి.)*
- **Recommended Free Option (Cloudflare R2 — 10 GB free):** Create a private R2 bucket -> create an R2 API Token (Object Read & Write for that bucket) -> note `Bucket`, `Endpoint URL`, `Access Key ID`, `Secret Access Key`. Keep public access **disabled**.

### Step C: Deploy Backend to Render (Docker + Neon + S3)
*(తెలుగు: Backend కోడ్‌లో Chromium PDF ఉన్నందున `render.yaml` ద్వారా Render Docker లో deploy చేయండి.)*
1. Sign in to [Render](https://render.com) with GitHub -> **New +** -> **Blueprint** (or **Web Service** -> Docker).
2. Select your GitHub repository. Render reads [render.yaml](file:///c:/Users/DELL/Downloads/invoiceApp/render.yaml) (`dockerfilePath: ./backend/Dockerfile`, `dockerContext: .`).
3. Fill all `sync: false` environment variables from Section 4 (generate a 64-hex `FIELD_ENCRYPTION_KEY`, paste your Neon `DATABASE_URL`, paste R2/S3 credentials; temporarily put `https://placeholder.vercel.app` for `CORS_ORIGIN` until Step D gives your real Vercel URL).
4. Wait for deploy to succeed and verify:
   - `GET https://<YOUR-BACKEND>.onrender.com/health/live` -> `{"status":"ok"}`
   - `GET https://<YOUR-BACKEND>.onrender.com/health/ready` -> `{"status":"ready","database":"external-postgres","storageProvider":"S3",...}`

### Step D: Deploy Frontend to Vercel
*(తెలుగు: ఇప్పుడు Vercel లో Frontend ని deploy చేసి Backend URL తో కనెక్ట్ చేయండి.)*
1. Sign in to [Vercel](https://vercel.com) -> **Add New Project** -> Import your GitHub repository.
2. Under **Root Directory**, select **`frontend`**. Ensure **Include source files outside of the Root Directory** is enabled (default on Vercel, required because `frontend` imports `../shared/src`).
3. Verify settings:
   - **Framework Preset:** `Vite`
   - **Install Command:** `npm install`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Add Frontend Environment Variables:
   - `VITE_API_BASE_URL=https://<YOUR-BACKEND>.onrender.com/api`
   - `VITE_USE_MOCK_API=false`
5. Click **Deploy** and note your Vercel HTTPS URL (`https://<YOUR-APP>.vercel.app`).

### Step E: Connect CORS & Verify End-to-End
*(తెలుగు: చివరగా Render లో మీ Vercel URL ని `CORS_ORIGIN` లో ఇచ్చి సేవ్ చేయండి.)*
1. In Render -> Environment -> update `FRONTEND_URL` and `CORS_ORIGIN` to `https://<YOUR-APP>.vercel.app` and redeploy.
2. Run final verification across all 4 roles and test the **Tour Operator GST Tax Invoice** using clearly marked `[TEST]` Draft data (do not finalize fake test invoices in production unless testing cancellation/void lifecycle cleanly).

---

## 6. Deployment Endpoints & Verification Status

| Item | Status |
| :--- | :--- |
| Frontend Production URL (Vercel) | *Pending user GitHub push & Vercel import* |
| Backend Production API URL (Render) | *Pending user GitHub push & Render deploy* |
| Backend Health URL (`/health/ready`) | *Pending Render deploy* |
| Neon PostgreSQL Connection (`invoicegen`) | Verified connected locally; preserved non-destructively |
| Pre-deploy Tests & Builds (`backend` + `frontend`) | Passed after final edit (18 backend tests, 17 frontend tests, TypeScript & Vite/TSC builds) |
| Tour Operator GST Invoice (Production URL Smoke Test) | *Pending live URLs after Steps A–E* |
