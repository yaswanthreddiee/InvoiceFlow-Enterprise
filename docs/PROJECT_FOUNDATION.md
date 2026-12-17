# Project Foundation, Structure & Development Conventions

## 1. Proposed Workspace Folder Structure

```text
invoiceApp/
├── .env.example
├── .gitignore
├── README.md
├── docs/
│   ├── PROJECT_FOUNDATION.md
│   ├── architecture/
│   │   ├── SYSTEM_ARCHITECTURE.md
│   │   ├── FRONTEND_ARCHITECTURE.md
│   │   ├── BACKEND_ARCHITECTURE.md
│   │   ├── DATABASE_ARCHITECTURE.md
│   │   ├── API_DESIGN.md
│   │   ├── SECURITY_DESIGN.md
│   │   ├── DEPLOYMENT_DESIGN.md
│   │   ├── USER_WORKFLOWS.md
│   │   └── REQUIREMENT_TRACEABILITY.md
│   └── diagrams/
│       ├── HIGH_LEVEL_ARCHITECTURE.mmd
│       ├── FRONTEND_ARCHITECTURE.mmd
│       ├── BACKEND_ARCHITECTURE.mmd
│       ├── DATABASE_ER_DIAGRAM.mmd
│       ├── DATA_FLOW.mmd
│       └── USER_WORKFLOWS.mmd
├── shared/
│   └── src/
│       └── contracts.ts            # Pure TS interfaces & enums shared across FE/BE
├── frontend/
│   └── src/
│       ├── app/                    # Router, providers (MUI Theme, React Query, Auth)
│       ├── shared/                 # API client, UI components, condition evaluator
│       └── features/               # auth, dashboard, templates, invoices, customers, products, payments, reports, admin
├── backend/
│   └── src/
│       ├── config/                 # Zod-validated env config
│       ├── db/
│       │   ├── migrations/         # Forward-only SQL migrations
│       │   └── seeds/              # Idempotent roles, permissions, categories, bootstrap admin
│       ├── middleware/             # AuthN, RBAC guard, validation, rate-limit, error handler
│       ├── modules/                # 14 modular monolith domain modules
│       ├── shared/                 # Decimal/AST utils, storage adapter, queue port, logger
│       └── worker/                 # Playwright PDF & notification background worker entrypoint
└── infrastructure/
    └── docker/                     # Dockerfiles (api, worker, web), nginx.conf, docker-compose.yml
```

## 2. Database Migration & Seed Strategy
- **Migrations (`backend/src/db/migrations/`)**: Numbered, forward-only SQL migrations (`0001_init_rbac.sql`, `0002_company_templates.sql`, etc.) executed transactionally with checksum verification.
- **Immutability Triggers**: Applied via migration for `invoice_snapshots` (`BEFORE UPDATE OR DELETE` exception) and `audit_logs` privilege restrictions.
- **Seeds (`backend/src/db/seeds/`)**: Idempotent (`ON CONFLICT DO NOTHING` / upsert) seeders for the 4 default roles, canonical permission codes, 11 template categories, Indian GST state master codes, default `invoice_sequences`, and bootstrap admin.

## 3. Environment Configuration Strategy
- `.env.example` documents every required variable; `.env` is gitignored.
- Backend validates `process.env` at boot using Zod and exits immediately if required secrets (`JWT_ACCESS_SECRET`, `FIELD_ENCRYPTION_KEY`, `DATABASE_URL`) are missing or malformed.
- `PUBLIC_SIGNUP_ENABLED` defaults to `false` across all environments.

## 4. Git & Development Conventions
- **Branching**: `main` (production-ready), `develop` (integration), `feat/<module>-<short-desc>`, `fix/<issue>`.
- **Commits**: Conventional Commits (`feat(templates): add conditional visibility rule builder`, `fix(gst): handle utgst state split`).
- **Code Quality**:
  - TypeScript `strict: true` in `shared`, `frontend`, and `backend`.
  - ESLint + Prettier enforced pre-commit.
  - All financial calculations require unit tests using `decimal.js` covering intra-state, inter-state, UTGST, inclusive/exclusive pricing, and rounding edge cases.
  - No `eval()` or dynamic JS execution anywhere in the codebase.
