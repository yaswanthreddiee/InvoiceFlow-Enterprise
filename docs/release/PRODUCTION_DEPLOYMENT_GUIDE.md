# Production & Local Deployment Guide

---

## 1. Local Development Setup (Zero-Dependency Mode — `USE_EMBEDDED_PG=true`)

Use this mode for fast evaluation on machines without Docker or PostgreSQL installed (`PGlite` runs PostgreSQL 16 WASM locally). Do **not** use embedded PostgreSQL in production (`backend/src/config/env.ts` blocks `USE_EMBEDDED_PG=true` when `NODE_ENV=production`).

```powershell
# 1. Install dependencies
cd backend; npm install
cd ..\frontend; npm install

# 2. Configure environment files from examples
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
# Set frontend\.env:
#   VITE_USE_MOCK_API=false
#   VITE_API_BASE_URL=http://localhost:4000/api

# 3. Start backend (auto-applies 0001_init_schema.sql and seeds 4 demo roles)
cd backend; npm run dev

# 4. Start frontend in a separate terminal
cd frontend; npm run dev
```

Demo seed credentials (`SEED_DEFAULT_PASSWORD` default `ChangeMe@123!`):
- `admin@apextech.in` (`COMPANY_ADMIN`)
- `templates@apextech.in` (`TEMPLATE_MANAGER`)
- `accounts@apextech.in` (`ACCOUNTS_MANAGER`)
- `operator@apextech.in` (`EMPLOYEE`)

Swagger OpenAPI docs: `http://localhost:4000/api/docs`

---

## 2. Docker-Based Local Stack (PostgreSQL + MinIO + Mailpit + Nginx)

> Note: Docker Engine was not present on the build verification host; inspect `.env.example` and override placeholders before starting.

```bash
cp .env.example .env
docker compose up --build -d
```

Services provisioned by `docker-compose.yml`:
- **Nginx Reverse Proxy:** `http://localhost:8080` (`/api/*` -> backend, `/*` -> frontend SPA)
- **PostgreSQL 16:** `127.0.0.1:5432` (initialized with `0001_init_schema.sql`, Prisma migrate & seed)
- **MinIO Object Storage:** `http://127.0.0.1:9001` UI / `9000` S3 endpoint (`minio-init` creates private bucket `invoice-app-private` with anonymous access disabled)
- **Mailpit SMTP Catch-All:** `http://127.0.0.1:8025` UI / `1025` SMTP

---

## 3. Required Environment Variables

See `.env.example` at repository root and `backend/.env.example`:

- **Core:** `NODE_ENV`, `PORT`, `CORS_ORIGIN`, `PUBLIC_SIGNUP_ENABLED=false`
- **Database:** `USE_EMBEDDED_PG=false`, `DATABASE_URL=postgresql://user:pass@host:5432/invoice_app`
- **Secrets (must NOT equal dev defaults in `NODE_ENV=production`):**
  - `JWT_ACCESS_SECRET` (>=16 chars, 32+ bytes random hex recommended)
  - `JWT_REFRESH_SECRET` (distinct random secret)
  - `FIELD_ENCRYPTION_KEY` (64 hex chars / 32 bytes)
  - `FILE_SIGNING_SECRET` (distinct random secret)
- **Private Storage (`STORAGE_PROVIDER=S3` or `LOCAL_PRIVATE` / `GCS`):**
  - `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` (optional for AWS S3, set for MinIO/R2/GCS S3-interop), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `SIGNED_URL_TTL_SECONDS=300`
- **SMTP Email (`SMTP_ENABLED=true|false`):**
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- **WhatsApp Business API (Optional):**
  - `WHATSAPP_ENABLED=false` (set `true` with `WHATSAPP_BUSINESS_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` for official Meta Cloud API integration)
- **PDF Rendering:**
  - `CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`

---

## 4. Database Setup, Migration & Seed Data (External PostgreSQL)

1. Provision PostgreSQL 16+ database and restricted application role on your managed PostgreSQL server (AWS RDS, GCP Cloud SQL, Azure PG, or private VM).
2. Point `DATABASE_URL` to the managed instance (`?sslmode=require` recommended).
3. Run Prisma migrations from `backend/`:
   ```bash
   npx prisma migrate deploy
   ```
   This applies `backend/prisma/migrations/0001_init_schema/migration.sql` (including all constraints, indexes, and the `trg_immutable_invoice_snapshots` immutability trigger).
4. **Initial Production Bootstrapping:** Do **not** leave demo passwords in production. Either set a strong temporary `SEED_DEFAULT_PASSWORD` and force immediate rotation, or insert initial roles, permissions, and your Company Administrator record securely and change credentials immediately.

---

## 5. Storage, SMTP & WhatsApp Configuration

### External Amazon S3 / Google Cloud Storage
- **Amazon S3:** Create a private bucket with **Block All Public Access = ON** and SSE-S3 / KMS encryption. Create an IAM policy granting only `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on that bucket. Set `STORAGE_PROVIDER=S3`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, leaving `S3_ENDPOINT` unset and `S3_FORCE_PATH_STYLE=false`.
- **Google Cloud Storage:** Enable S3 HMAC interoperability keys on a private GCS bucket and configure `S3_ENDPOINT=https://storage.googleapis.com` with `STORAGE_PROVIDER=S3` (note: native GCS JSON SDK is unimplemented; S3 interoperability mode is supported).

### SMTP Provider
- Set `SMTP_ENABLED=true` and provide credentials from AWS SES, Postmark, SendGrid, or Google Workspace SMTP relay. If `SMTP_ENABLED=false`, `/api/invoices/:id/share` fails safely with `503 SMTP_NOT_CONFIGURED`.

### WhatsApp Business API
- Leave `WHATSAPP_ENABLED=false` unless Meta WhatsApp Business Cloud API credentials are provisioned. Unofficial WhatsApp automation is never used; preview screen falls back to safe `https://wa.me/` client share link when authorized.

---

## 6. Production Docker Packaging & Nginx HTTPS

1. Create `.env.production` from `.env.example` with strong secrets (`NODE_ENV=production`, `USE_EMBEDDED_PG=false`, external `DATABASE_URL`, S3 credentials, SMTP credentials).
2. Configure TLS certificates under `./infrastructure/nginx/certs/` (`fullchain.pem`, `privkey.pem`) — or terminate TLS at an upstream AWS ALB / Cloudflare Tunnel — and uncomment the `443 ssl http2` block in `infrastructure/nginx/nginx.conf`.
3. Build and start production services:
   ```bash
   docker compose -f docker-compose.prod.yml up --build -d
   ```
4. Verify service health:
   - `GET /health/live` -> `{"status":"ok"}`
   - `GET /health/ready` -> `{"status":"ready","database":"connected","storageProvider":"S3",...}`

---

## 7. Application Update, Rollback & Troubleshooting

### Zero-Loss Upgrade & Rollback
1. **Before deploying migrations:** Run `infrastructure/scripts/backup-postgres.sh` (verify `.sha256`).
2. Pull new image / release tag and run `npx prisma migrate deploy` inside backend container before shifting traffic.
3. Rollback: Deploy previous image tag; if a schema change must be reverted, restore from pre-upgrade PostgreSQL dump using `infrastructure/scripts/restore-postgres.sh`.

### Common Troubleshooting
- **Backend exits immediately with `ENV validation error` in production:** Verify `USE_EMBEDDED_PG=false`, all 4 secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `FIELD_ENCRYPTION_KEY`, `FILE_SIGNING_SECRET`) are customized from defaults, and `S3_*` credentials are provided when `STORAGE_PROVIDER=S3`.
- **PDF download fails in Linux container:** Ensure `CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium` (configured in `backend/Dockerfile`) and `fonts-noto-*` packages are installed.
- **`401 Unauthorized` on page refresh:** Confirm Nginx proxies `/api/` cleanly without stripping `Cookie` or `Set-Cookie` headers and that HTTPS + domain origin matches `CORS_ORIGIN`.
