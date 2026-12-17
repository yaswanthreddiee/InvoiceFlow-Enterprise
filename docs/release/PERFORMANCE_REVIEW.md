# Performance Review Report

## 1. Frontend Bundle & Code-Splitting Results

During Master Prompt 4, `frontend/src/app/routes.tsx` was refactored to lazy-load all authenticated page modules via `React.lazy` + `Suspense`, paired with explicit manual chunks in `frontend/vite.config.ts`.

### Observed Production Build Output (`vite build`, 18.23s)
- `dist/assets/index-CQWcI3NG.js`: **319.20 kB** (`gzip: 101.66 kB`) — core app shell & auth entry
- `dist/assets/vendor-react-DzSHShx3.js`: **163.03 kB** (`gzip: 53.21 kB`) — React / Router / Query
- `dist/assets/vendor-mui-DyaGW4Vw.js`: **384.53 kB** (`gzip: 115.58 kB`) — Material UI components
- `dist/assets/vendor-charts-BuN7xlsj.js`: **423.96 kB** (`gzip: 113.67 kB`) — Recharts (loaded on Dashboard/Reports)
- Route-specific page chunks (loaded on demand):
  - `TemplateBuilderPage`: `27.30 kB` (`gzip: 7.75 kB`)
  - `InvoiceDocumentPreview`: `27.03 kB` (`gzip: 9.14 kB`)
  - `DynamicFormRenderer`: `16.79 kB` (`gzip: 4.92 kB`)
  - Remaining feature routes (`DashboardPage`, `CustomersPage`, `PaymentsPage`, `ReportsPage`, etc.): **2–10 kB** each.

## 2. Backend & Database Efficiency
- **Indexed Queries & Row-Level Sequence Locking:** `0001_init_schema.sql` establishes indexes across foreign keys (`customer_id`, `template_id`, `invoice_id`, `actor_user_id`), invoice statuses, dates, and audit timestamps. Concurrency-safe invoice numbering locks only the targeted `invoice_sequences` row (`FOR UPDATE`) inside the finalization transaction rather than locking entire tables.
- **Debounced Calculation Sync (`250ms`):** `DynamicFormRenderer.tsx` renders immediate Decimal.js preview feedback locally while debouncing authoritative `POST /api/templates/:id/calculate` calls to avoid excessive API chatter during keystrokes.
- **Browser Reuse for PDF Rendering:** `pdf.service.ts` reuses a shared Chromium browser instance across PDF generation requests rather than cold-launching Chromium per invoice, completing single-page (`68,815` bytes) and 30-item multi-page PDF generation within test runs.

## 3. Caching & Pagination Boundaries
- **Permission-Guarded Queries:** Removed unguarded `customers` / `products` queries in `TemplateBuilderPage.tsx`, preventing wasted network requests and `403` error round-trips.
- **No Sensitive Cross-User Shared Caching:** React Query caches are cleared on `logout()`, and API responses do not set public cache headers on sensitive documents or user data.

## 4. Remaining Performance Limitations
1. **Sequential Large-Volume Reports Export:** `reportService.getReportsBundle()` aggregates current operational windows effectively for single-company volume, but multi-year archives (100k+ invoices) would benefit from server-side streaming CSV exports and cursor pagination.
2. **Synchronous PDF Generation in Request Cycle:** Chromium PDF rendering runs inline during `GET /api/invoices/:id/pdf` and `GET /api/payments/:id/receipt` (using cached `fileId` once generated for immutable issued invoices). Under high concurrent bursts, moving PDF generation into a Redis/BullMQ worker queue is recommended.
3. **Production PostgreSQL Connection Pooling (`connection_limit`):** External PostgreSQL deployments should size `DATABASE_URL` pool parameters appropriately for container concurrency.
