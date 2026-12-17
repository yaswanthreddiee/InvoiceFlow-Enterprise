# Backend Security & Data Protection

- **HTTP Hardening:** `helmet()`, strict `CORS_ORIGIN` allowlist with `credentials: true`, JSON payload cap (`5mb`), correlation `X-Request-Id`.
- **Rate Limiting:** Sliding-window limits on `/api/auth/login`, `/forgot-password`, `/reset-password`, and `/api/*`.
- **Input & File Validation:** Zod schemas validate all route payloads; `multer` uploads enforce byte limits, MIME-extension matching, and PDF/PNG magic-byte checks.
- **Cryptography:** `scrypt` password hashing, `AES-256-GCM` field encryption helper (`crypto.ts`), HMAC-signed private download tokens, SHA-256 hashed refresh/reset tokens.
- **Structured Redaction:** `pino` logger redacts passwords, authorization headers, cookies, and tokens.
- **Immutable Audit Trail:** `audit_logs` records logins, failed logins, employee/role updates, template publishes, invoice finalization/cancellation, payments, and reversals.
