# Security & Financial Integrity Architecture

**Scope:** Single-company internal application (PRD §25, §25.1, §25.2)

---

## 1. Authentication & Session Security
- **No Public Self-Registration**: `POST /api/auth/register` does not exist. Employees can only be created or invited by an authenticated user with `employees:write` (`Company Administrator`).
- **Password Hashing**: `Argon2id` (memoryCost 64 MiB, timeCost 3, parallelism 1) via `argon2` package.
- **Token & Session Lifecycle**:
  - Short-lived Access JWT (`15m` expiry, signed with RS256 or HS256 rotated secret).
  - Rotating Refresh Token (`7d` expiry) stored in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie; only its SHA-256 hash is persisted in `user_sessions`.
  - Logout or admin deactivation (`status = 'INACTIVE'`) immediately revokes active rows in `user_sessions`.
- **Forgot / Reset Password**: Generates cryptographically random 32-byte token, stores SHA-256 hash in `password_reset_tokens` with 30-minute TTL and single-use `used_at` enforcement.
- **Optional Google OAuth**: Verifies Google ID token audience/signature; matches **only** existing `ACTIVE` employee records by verified email (never auto-provisions unknown accounts).
- **Brute-Force Protection**: Sliding-window rate limit on `/api/auth/login` and `/api/auth/forgot-password` (e.g., 5 attempts / 15 min per IP + email key).

---

## 2. Backend Role-Based Authorization (RBAC)
- **Zero Trust UI**: Sidebar visibility and disabled buttons are convenience UX only. **Every** Express route enforces `requireAuth` and `requirePermission('...')`.
- **Dynamic Permission Resolution**:
  1. Load `role_permissions` for `user.role_id`.
  2. Overlay any per-user grants/revocations from `user_permissions`.
  3. Cache resolved permission set in request context (and invalidate Redis cache on role/user permission update).
- **Row-Level & Field-Level Controls**:
  - `invoices:read_own` scopes queries with `WHERE created_by = :currentUserId`; `invoices:read_all` unlocks company-wide invoices.
  - `products.cost_price` is **stripped at the service/DTO layer** unless the caller holds `products:read_cost`.

---

## 3. Safe Formula & Calculation Security (No Arbitrary JS Execution)
- **Prohibition**: `eval()`, `new Function()`, Node `vm`, or third-party JS expression evaluators are **strictly forbidden**.
- **Safe DSL Pipeline**:
  - `template_calculations.expression_ast` is tokenized by a strict lexical grammar supporting only numeric literals, declared `fieldKey` identifiers, arithmetic (`+`, `-`, `*`, `/`), comparisons, logical operators, and pure mathematical functions (`SUM`, `AVG`, `MIN`, `MAX`, `ROUND`, `FLOOR`, `CEIL`, `ABS`, `IF`).
  - Static validation on template save/publish performs DAG topological sorting to prevent cycles or infinite recursion.
  - Runtime evaluation runs exclusively over `Decimal` objects (`decimal.js`).

---

## 4. Financial Integrity & GST Compliance (PRD §25.1 & §25.2)

| Control | Implementation Mechanism |
|---|---|
| **No Floating-Point Errors** | All arithmetic uses `decimal.js` (`precision: 28`, `ROUND_HALF_UP`) in backend services and PostgreSQL `NUMERIC(18,4)` / `NUMERIC(18,2)` columns. |
| **Authoritative Server Calculation** | Totals sent from frontend are ignored on Save/Finalize; backend recalculates subtotal, discounts, GST split, rounding, and grand total from raw inputs + pinned `template_version`. |
| **Concurrency-Safe Numbering** | `SELECT ... FOR UPDATE` on `invoice_sequences` inside the finalization DB transaction guarantees monotonic unique numbers (`INV/2026-27/0001`). |
| **Immutable Finalized Invoices** | `PUT /api/invoices/:id` rejects any invoice where `document_status != 'DRAFT'` with `409 Conflict`. Corrections require **Cancel/Void** (with mandatory reason) or issuing a **Credit Note / Debit Note**. |
| **Historical Snapshots** | `invoice_snapshots` captures `company_snapshot`, `customer_snapshot`, `template_version_snapshot`, `calculation_breakdown`, and `rendered_payload` on issuance. A DB `BEFORE UPDATE OR DELETE` trigger blocks modifications. |
| **Indian GST Rules** | Validates 15-char GSTIN format & checksum, HSN/SAC codes, Place of Supply state code, Intra-state (`CGST + SGST` or `CGST + UTGST`) vs Inter-state (`IGST`), inclusive/exclusive pricing, exempt/nil-rated/non-GST, reverse-charge flag, and explicit foreign-currency tax treatment. |

---

## 5. File Upload, Private Storage & Encryption
- **Upload Validation**: Enforce allowlisted extensions + magic-byte MIME verification (`image/png`, `image/jpeg`, `application/pdf`, `text/csv`), max file size limits (e.g., 5 MB logos, 15 MB design PDFs), and randomized UUID storage keys (`storage_key`)—never user-supplied paths.
- **Private Cloud Storage**: GCS/S3 buckets have **Public Access Blocked**. Every invoice PDF, payment receipt, logo, and signature is served via short-lived signed URLs (`<= 300 seconds`) or authenticated backend streaming after checking RBAC ownership.
- **Sensitive Data Encryption**:
  - **In Transit**: TLS 1.2/1.3 enforced at reverse proxy; HSTS enabled.
  - **At Rest**: PostgreSQL & GCS/S3 volume encryption + application-level **AES-256-GCM** encryption for sensitive fields such as `company_settings.bank_details.accountNumberEncrypted` and OAuth/SMTP credentials.

---

## 6. Audit Logging & Disaster Recovery
- **Immutable Audit Trail**: `audit_logs` records `actor_user_id`, `action`, `entity_type`, `entity_id`, `before_state`, `after_state`, `ip_address`, `user_agent`, and `created_at` for logins, failed logins, employee/permission edits, template publishes, invoice finalization/cancellation, payments, credit/debit notes, and report exports. DB app user has `INSERT` + `SELECT` only on `audit_logs`.
- **Database Backups**: Automated daily encrypted `pg_dump` snapshots + PostgreSQL WAL archiving for Point-In-Time Recovery (PITR) stored in cross-region private object storage; GCS/S3 bucket versioning enabled for invoice PDFs.
