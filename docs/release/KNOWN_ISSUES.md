# Known Issues, Limitations & Pre-Production Blockers

## 1. Environment-Blocked Verifications (Must Run on Staging Before Go-Live)
1. **Docker Build & Compose Stack Execution:** `docker` is not installed on the local development workstation, so `docker compose up --build` and `docker-compose.prod.yml` runtime orchestration remain unexecuted.
2. **External PostgreSQL Migration & `pg_dump`/`pg_restore` Test:** `psql`/`pg_dump`/`pg_restore` binaries are absent on this host. Embedded PostgreSQL (`PGlite`) validated DDL triggers and dump/restore parity, while `npx prisma migrate deploy` and `infrastructure/scripts/{backup,restore}-postgres.sh` must be executed once against a real PostgreSQL 16 instance.
3. **S3 / MinIO Object Storage Runtime:** `@aws-sdk/client-s3` upload/presign logic compiled and passes TypeScript checks, while live bucket upload/download awaits a running MinIO container or AWS S3 IAM credentials.
4. **Live SMTP Email Delivery:** `nodemailer` transport compiled cleanly; local `/share` verified honest `503 SMTP_NOT_CONFIGURED` fallback. Live SMTP dispatch requires Mailpit (Docker) or SES/SMTP relay credentials.
5. **HTTPS / TLS Certificates:** `infrastructure/nginx/nginx.conf` has TLS termination commented out until real certificates (`fullchain.pem`, `privkey.pem`) or an external TLS terminator (ALB/Cloudflare) are attached.
6. **WhatsApp Business Cloud API:** Disabled by default (`WHATSAPP_ENABLED=false`). Official Meta Cloud API template messaging awaits business verification credentials (`WHATSAPP_BUSINESS_API_TOKEN`).

---

## 2. Known Application & Dependency Limitations
1. **`npm audit` Major Upgrade Advisories:**
   - Frontend: `3 vulnerabilities (1 moderate, 2 high)` in `react-router-dom` (v6 -> v7) and `zod` (v3 -> v4).
   - Backend: `5 high severity vulnerabilities` in `prisma` CLI transitive deps (`deepmerge-ts`, `effect`) and `zod` (v3 -> v4). Fixing `zod`/`react-router-dom` requires breaking major version upgrades post-release.
2. **Native GCS SDK Provider (`STORAGE_PROVIDER=GCS`):** Currently GCS storage works via S3 HMAC interoperability (`STORAGE_PROVIDER=S3` with `S3_ENDPOINT=https://storage.googleapis.com`); native `@google-cloud/storage` client binding is not implemented (`file.service.ts` supports `LOCAL_PRIVATE` and `S3`).
3. **Inline PDF Generation Concurrency:** PDF rendering uses a shared Playwright Chromium process inline during API calls rather than an external Redis/BullMQ queue worker. Adequate for single-company invoice rates; heavy batch bursts would benefit from background queueing.
4. **Node v26 `localStorage` Experimental Warning in Vitest:** Running Vitest under Node v26 emits an experimental `--localstorage-file` warning on STDERR; polyfilled cleanly in `frontend/src/test/setup.ts`.
5. **Dual Migration Files (`prisma/migrations` & `src/db/migrations`):** Both `backend/prisma/migrations/0001_init_schema/migration.sql` (for external PostgreSQL `prisma migrate deploy`) and `backend/src/db/migrations/0001_init_schema.sql` (for embedded `PGlite` bootstrap) must be kept synchronized whenever adding future schema migrations.
