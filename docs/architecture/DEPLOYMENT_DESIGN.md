# Deployment & Infrastructure Architecture

**Target Environment:** Containerized Docker deployment (single-company internal hosting on Cloud VM / Managed Containers / Kubernetes)

---

## 1. Deployment Architecture Diagram

```mermaid
flowchart TB
    Users["Internal Employees & Admins\n(Browser / Future Android)"] -->|HTTPS 443| LB["Nginx Reverse Proxy / Cloud LB\n(TLS Termination, Gzip, Static Assets)"]

    subgraph DockerNetwork["Private Application Network"]
        LB -->|/| Frontend["Web Container\n(React SPA Static Bundle)"]
        LB -->|/api/*| API1["Backend API Container #1\n(Express Modular Monolith)"]
        LB -->|/api/*| API2["Backend API Container #2\n(Horizontal Scale)"]

        API1 & API2 --> PG[("PostgreSQL 16\nPrimary + WAL Backups")]
        API1 & API2 --> Redis[("Redis 7 (Optional)\nBullMQ + Cache + Rate Limit")]
        Redis --> Worker["PDF & Job Worker Container\n(Playwright + Headless Chromium + Fonts)"]
        Worker --> PG
    end

    Worker -->|Private SDK / IAM| Bucket[("Private Cloud Storage\n(GCS / Amazon S3)")]
    API1 & API2 -->|Signed URLs / Uploads| Bucket
    Worker -->|SMTP / API| Comms["Email / Optional SMS & WhatsApp"]
```

---

## 2. Container Topology

| Service | Image Base | Responsibilities | Scaling & Resource Notes |
|---|---|---|---|
| **`proxy` (Nginx)** | `nginx:alpine` | TLS termination, HTTP->HTTPS redirect, security headers, static SPA serving, `/api/*` reverse proxy | Stateless |
| **`api` (Backend Monolith)** | `node:20-alpine` | REST APIs, AuthN/RBAC, Dynamic Form & GST Calculation Engine, DB transactions | Stateless; scales horizontally (`API #1..N`) behind LB |
| **`worker` (Async Worker)** | `mcr.microsoft.com/playwright:v1.x-noble` | Headless Chromium PDF rendering, receipt PDFs, bulk CSV/Excel exports, notifications, recurring invoice scheduler | Memory-isolated (1–2 GB RAM per worker, `concurrency=2-4` browser contexts) |
| **`postgres`** | `postgres:16-alpine` | Primary ACID transactional store & snapshots | Persistent SSD volume + daily encrypted backups |
| **`redis` *(Optional)*** | `redis:7-alpine` | BullMQ queue broker, rate-limit counters, published template schema cache | If omitted, `JobQueuePort` falls back to `background_jobs` table in PostgreSQL |

---

## 3. Environment Configuration Strategy

All configuration is injected via environment variables and **validated at startup with Zod** (application fails fast on missing critical secrets):

- **Core**: `NODE_ENV`, `PORT`, `APP_BASE_URL`, `CORS_ORIGIN`, `PUBLIC_SIGNUP_ENABLED=false`
- **Database**: `DATABASE_URL`, `DB_POOL_MIN`, `DB_POOL_MAX`, `DB_SSL_MODE`
- **Security**: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `FIELD_ENCRYPTION_KEY` (32-byte hex), `GOOGLE_CLIENT_ID` (optional)
- **Storage**: `STORAGE_PROVIDER` (`GCS` | `S3` | `LOCAL_DEV`), `STORAGE_BUCKET`, `SIGNED_URL_TTL_SECONDS=300`
- **Queue / Cache**: `QUEUE_DRIVER` (`redis` | `postgres`), `REDIS_URL` (optional)
- **PDF**: `PLAYWRIGHT_CONCURRENCY=3`, `PDF_TIMEOUT_MS=15000`
- **Bootstrap Admin**: `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME` (used only by initial idempotent seed)

---

## 4. Observability, Health Checks & Performance Verification

- **Health Endpoints**:
  - `GET /health/live`: Process uptime check.
  - `GET /health/ready`: Verifies PostgreSQL (`SELECT 1`), optional Redis `PING`, and Storage connectivity.
- **Structured Logging**: `pino` JSON logs with `requestId`, `userId`, `route`, `statusCode`, and `durationMs` (PII/passwords/tokens redacted).
- **Performance Targets (PRD §26.1)**:
  - Dashboard `< 3s`: Backed by composite invoice date/status indexes and cached summary queries.
  - Dynamic form `< 2s`: Published `form-schema` cached in Redis/memory keyed by `template_version_id`.
  - PDF generation `< 5s`: Warm Chromium browser instance in `worker` container with pre-loaded local Unicode fonts (zero external font CDN latency).
- **Backup & Recovery**: Automated nightly `pg_dump -Fc` encrypted with KMS/GPG and pushed to GCS/S3, paired with continuous WAL archiving.
