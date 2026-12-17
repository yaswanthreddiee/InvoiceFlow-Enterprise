# Dynamic Invoice Generator & Business Management System

**Single-Company Internal Business Application (India-First / Indian GST Compliant)**

> **Core Product Principle (PRD v1.1):** Create a template once. Configure its fields and calculations. Generate unlimited invoices using the same template without changing application code.

## Architecture Documentation Index

- [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md)
- [Frontend Architecture](docs/architecture/FRONTEND_ARCHITECTURE.md)
- [Backend Architecture](docs/architecture/BACKEND_ARCHITECTURE.md)
- [Database Architecture](docs/architecture/DATABASE_ARCHITECTURE.md)
- [API Design & Contracts](docs/architecture/API_DESIGN.md)
- [Security & Financial Integrity](docs/architecture/SECURITY_DESIGN.md)
- [Deployment & Infrastructure](docs/architecture/DEPLOYMENT_DESIGN.md)
- [Business Workflows](docs/architecture/USER_WORKFLOWS.md)
- [Requirement Traceability Matrix](docs/architecture/REQUIREMENT_TRACEABILITY.md)
- [Project Foundation & Conventions](docs/PROJECT_FOUNDATION.md)

## Mermaid Diagrams

- [High-Level Architecture](docs/diagrams/HIGH_LEVEL_ARCHITECTURE.mmd)
- [Frontend Architecture](docs/diagrams/FRONTEND_ARCHITECTURE.mmd)
- [Backend Architecture](docs/diagrams/BACKEND_ARCHITECTURE.mmd)
- [Database ER Diagram](docs/diagrams/DATABASE_ER_DIAGRAM.mmd)
- [Data Flow Diagram](docs/diagrams/DATA_FLOW.mmd)
- [User Workflows](docs/diagrams/USER_WORKFLOWS.mmd)

## Workspace Layout

```text
invoiceApp/
├── docs/                  # Architecture specs, ER & workflow diagrams
├── shared/                # Shared TypeScript contracts & enums (Frontend + Backend)
├── frontend/              # React + TypeScript + Material UI SPA (Phase 1+ implementation)
├── backend/               # Express + TypeScript modular monolith & Playwright worker
└── infrastructure/        # Docker, Nginx, and deployment configs
```
