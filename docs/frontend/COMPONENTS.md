# Frontend Reusable Component Catalog

| Component | Path | Purpose & Capabilities |
|---|---|---|
| `AppShell` | `src/layouts/AppShell.tsx` | Responsive persistent/drawer sidebar filtered by `hasAnyPermission`, top bar with `Ctrl+K` global search, theme toggle, notification popover, and user menu. |
| `PageContainer` | `src/layouts/PageContainer.tsx` | Standard page header with dynamic breadcrumbs, title, subtitle, and action slot. |
| `AuthLayout` | `src/layouts/AuthLayout.tsx` | Centered enterprise authentication card with mock-mode indicator badge. |
| `DataTable<T>` | `src/shared/components/DataTable.tsx` | Generic typed table with client/server-ready sorting, search filtering, pagination, loading skeletons, empty state, and error retry. |
| `DynamicFormRenderer` | `src/shared/components/DynamicFormRenderer.tsx` | Schema-driven dynamic form engine supporting all field types, conditional visibility/required rules, customer/product autofill, repeater product rows, live Decimal/GST breakdown, Save Draft, Live Preview, and Finalize. |
| `InvoiceDocumentPreview` | `src/shared/components/InvoiceDocumentPreview.tsx` | Print-friendly (`@media print`), zoomable invoice preview driven by `pdfBlocks`, `accentColor`, company profile, customer details, line items, GST breakdown, amount in words, and UPI QR (`qrcode.react`). |
| `StatCard` | `src/shared/components/StatCard.tsx` | Dashboard/report KPI card with tabular numerals and loading skeleton. |
| `StatusBadge` | `src/shared/components/StatusBadge.tsx` | Semantic status chip for Document, Payment, Template, and Employee statuses. |
| `ConfirmDialog` | `src/shared/components/ConfirmDialog.tsx` | Confirmation modal with optional mandatory reason input (used for Void/Cancel Invoice and Archive Template). |
| `PermissionGate` & `ProtectedRoute` | `src/shared/components/PermissionGate.tsx` | Declarative UI permission wrapper and React Router guard redirecting to `/login`, `/session-expired`, or `/access-denied`. |
| `EmptyState`, `ErrorState`, `LoadingSkeleton` | `src/shared/components/` | Consistent async UX states across all modules. |
