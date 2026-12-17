# Security Review Report

## 1. Authentication & Session Controls
- **Public Sign-Up Disabled:** `PUBLIC_SIGNUP_ENABLED=false` default enforced at backend (`POST /api/auth/register` always returns `403`), matching PRD single-company internal model. Employee accounts are administrator-provisioned only.
- **Password Hashing:** `scrypt` per-user salted hashing (`node:crypto`) verified; plaintext passwords never persisted or logged.
- **Token Lifecycle:** Short-lived JWT access tokens kept in frontend memory (`apiClient.ts`, avoiding `localStorage` XSS exposure) paired with `httpOnly`, `SameSite=Lax` refresh cookies scoped to `/api/auth`. Refresh token hashes stored in PostgreSQL (`refresh_tokens`), rotated on refresh, invalidated on reuse/logout, and checked against live user `status === 'ACTIVE'` so deactivated employees immediately receive `401` (`workflowsAndBackup.test.ts`).
- **Rate Limiting:** `express-rate-limit` applied to authentication endpoints (`authRateLimiter`).

## 2. Authorization & Data Exposure
- **Backend RBAC Enforcement:** Every protected route validates JWT signature, user `ACTIVE` status, and permission code via `requireAuth` + `requirePermission` middleware. Frontend route guards (`PermissionGate`) act strictly as UX convenience.
- **Field-Level Redaction:** Product `costPrice` is stripped server-side for non-privileged roles (`authAndRbac.test.ts`).
- **Immutable Finalized Invoices & Snapshots:** Attempts to edit non-`DRAFT` invoices return `409 IMMUTABLE_INVOICE`. PostgreSQL trigger `trg_immutable_invoice_snapshots` rejects `UPDATE` / `DELETE` operations directly at DB layer.

## 3. Input Validation, Injection & XSS Prevention
- **Request Validation:** Zod middleware (`validateBody`) strictly parses incoming request bodies and rejects malformed types.
- **Formula Sandbox (No Arbitrary Code Execution):** User-defined calculation expressions use a whitelisted tokenizer and recursive-descent AST evaluator (`safeFormulaEvaluator` / `calculation.service.ts`), rejecting arbitrary JavaScript/global object access (verified against `process.exit(1)` injection in `calculation.test.ts`).
- **HTML/PDF Rendering Escaping:** HTML generation in `pdf.service.ts` HTML-escapes dynamic invoice fields before passing templates to headless Chromium.
- **SQL Injection Defense:** Queries use parameterized Prisma ORM calls and parameterized `$queryRaw` / `$executeRaw` tagged templates.

## 4. File Storage, Secrets & Headers
- **Magic-Byte Upload Verification:** `file.service.ts` inspects binary magic headers (`%PDF`, JPEG `FF D8 FF`, PNG `89 50 4E 47`) regardless of `Content-Type` or file extension; disguised payloads return `422` (`workflowsAndBackup.test.ts`).
- **Private Document Access:** Invoice PDFs and receipts are stored privately (`LOCAL_PRIVATE` or private `S3` bucket with `mc anonymous set none`), accessible only via short-lived HMAC-signed or S3 pre-signed URLs (`SIGNED_URL_TTL_SECONDS=300`).
- **Production Environment Fail-Fast Guard (`backend/src/config/env.ts`):** When `NODE_ENV=production`, startup aborts with explicit errors if placeholder secrets (`dev-only-...`, default `FIELD_ENCRYPTION_KEY`) are present, if `USE_EMBEDDED_PG=true`, or if `STORAGE_PROVIDER=S3` lacks `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`.
- **HTTP Headers:** Backend configures `helmet`; `infrastructure/nginx/nginx.conf` configures `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `server_tokens off`, and `client_max_body_size 15m`.
- **Audit Log Sanitization:** Automated verification confirms audit entries redact secrets and never expose `JWT_ACCESS_SECRET` or user passwords.

## 5. Dependency Vulnerability Audit (`npm audit --omit=dev`)

Executed against both packages on current lockfiles:

### Frontend (`frontend/`) — Exit 1
- **Total:** **3 vulnerabilities (1 moderate, 2 high)**
  - `react-router` (`6.0.0 - 7.18.2`) / `react-router-dom`: Moderate/High advisories (`GHSA-wrjc-x8rr-h8h6`, `GHSA-337j-9hxr-rhxg`, `GHSA-7m2v-44vx-v55w`, `GHSA-x8j4-g9rr-8j87`). Mitigated in part because SSR hydration and `redirect()` server actions are unused in this SPA, and full upgrade requires breaking migration to `react-router-dom@7.18.7`.
  - `zod` (`<4.6.6`): High advisory (`GHSA-mrhx-c7xc-m3w5`, memory exhaustion on oversized constrained collections). Fix requires breaking major upgrade to `zod@4.6.7`.

### Backend (`backend/`) — Exit 1
- **Total:** **5 high severity vulnerabilities**
  - `prisma` / `@prisma/config` -> `deepmerge-ts` (`<8.0.0`, `GHSA-ggr8-5vv4-36mx`) & `effect` (`<=3.22.0`, `GHSA-7589-6fvf-x4pw`): CLI/tooling transitive dependencies.
  - `zod` (`<4.6.6`, `GHSA-mrhx-c7xc-m3w5`): Direct schema validation library; request body size limits (`express.json({ limit })`) mitigate oversized collection abuse, while upstream patch requires breaking major upgrade to `zod@4.6.7`.
  - Newly added production dependencies (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `nodemailer`) reported **0** advisories.

## 6. Remaining Security Limitations & Risks
1. **TLS Termination:** `nginx.conf` ships with the HTTPS `443` server block commented out until domain TLS certificates are mounted; production deployment must enable TLS (Nginx cert mount or upstream ALB/Cloudflare TLS termination) and set `CORS_ORIGIN` to the exact HTTPS origin.
2. **Audit Advisory Upgrades:** `react-router-dom` v7 and `zod` v4 major upgrades remain deferred post-v1.0 release to preserve schema/routing compatibility.
3. **Storage Clutter / Malware Scanning:** File uploads verify magic bytes and size (`10MB` default), but external antivirus/ClamAV scanning is not integrated.
4. **Refresh Cookie Scope Across Cross-Site Subdomains:** `sameSite: 'lax'` assumes frontend SPA and `/api` are served under the same site/domain behind Nginx (or localhost ports). Cross-domain separate hosting would require `SameSite=None; Secure`.
