# Backend Architecture — Modular Monolith

**Runtime:** Node.js 20+ / 26+, Express.js, TypeScript (`NodeNext`, `strict: true`)  
**ORM & Database:** Prisma 6 + PostgreSQL 16 (with `PGlite` embedded PostgreSQL WASM adapter support for local dev/tests when external PostgreSQL is not installed)  
**PDF Renderer:** `playwright-core` (Headless Chrome/Edge/Chromium) + `qrcode`  
**OpenAPI Docs:** Swagger UI served at `/api/docs` (`/api/docs.json`)

---

## Folder Structure (`backend/`)

```text
backend/
├── prisma/
│   ├── schema.prisma          # PostgreSQL Prisma schema (all models & Decimal precision)
│   └── seed.ts                # Idempotent seeder (roles, permissions, categories, sample data)
└── src/
    ├── config/env.ts          # Zod-validated environment configuration
    ├── constants/indianStates.ts
    ├── db/
    │   ├── prisma.ts          # PrismaClient factory (TCP Postgres or embedded PGlite)
    │   └── migrations/0001_init_schema.sql
    ├── docs/openapi.ts        # OpenAPI 3.0.3 specification
    ├── middleware/            # auth.ts, errorHandler.ts, rateLimit.ts, validate.ts
    ├── shared/                # crypto.ts, errors.ts, logger.ts
    └── modules/               # auth, employees, roles, company, customers, products,
                               # templates, dynamic-forms, calculations, invoices, pdf,
                               # payments, reports, notifications, audit, files
```
