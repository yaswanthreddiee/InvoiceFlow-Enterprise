# Frontend Architecture (Implementation Guide)

**Stack:** React 18.3, TypeScript (Strict), Vite 5, Material UI v6, React Router v6, TanStack React Query v5, React Hook Form + Zod, Recharts, `decimal.js`, Vitest + React Testing Library

---

## 1. Layer Separation

```text
frontend/src/
├── app/routes.tsx             # Route hierarchy + ProtectedRoute permission guards
├── config/env.ts              # Vite env configuration (VITE_API_BASE_URL, VITE_USE_MOCK_API)
├── constants/index.ts         # Indian GST states, tax rates, currencies, template categories, permission catalog
├── contexts/                  # AuthContext, ThemeContext (light/dark + accent), ToastContext
├── layouts/                   # AppShell (responsive sidebar + topbar + Ctrl+K search), AuthLayout, PageContainer
├── shared/components/         # Reusable DataTable, StatCard, StatusBadge, ConfirmDialog, DynamicFormRenderer, InvoiceDocumentPreview
├── services/                  # apiClient (Axios + ApiError), mockDb (localStorage dev store), and 8 domain service modules
├── types/index.ts             # Domain types extending @shared/contracts
├── utils/                     # conditionEvaluator, safeFormulaEvaluator (Decimal.js + safe AST), dynamicZodSchema, formatters
└── features/                  # Feature modules: auth, dashboard, templates, invoices, customers, products, payments, reports, company, employees, notifications, audit
```

---

## 2. Key Architectural Decisions
- **Zero Hardcoded Invoice Form**: `CreateInvoicePage` and `EditInvoiceDraftPage` mount `DynamicFormRenderer`, which reads `InvoiceTemplate.sections`, `fields`, `visibilityRule`, `repeaterColumns`, and `calculations` dynamically.
- **No Arbitrary JavaScript Execution**: Template calculations are validated and evaluated by a recursive-descent tokenizer/parser in `src/utils/safeFormulaEvaluator.ts` backed by `decimal.js`.
- **Clean Mock-to-API Switch**: UI components call domain services (`invoiceService`, `templateService`, `paymentService`, etc.) which check `env.useMockApi` and seamlessly swap between `mockDb` (`localStorage`) and `httpClient` (`Axios`).
- **UX-Only Role Enforcement**: Sidebar navigation and `ProtectedRoute` hide or block unauthorized screens in the browser; Master Prompt 3 backend APIs enforce real authorization.
