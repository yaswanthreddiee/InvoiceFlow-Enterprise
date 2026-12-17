# Frontend Architecture — Dynamic Invoice Generator & Business Management System

**Stack:** React.js 18+, TypeScript (Strict), Material UI (MUI v6), React Router v6, TanStack React Query v5, React Hook Form + Dynamic Zod Validation  
**Browser Support (PRD §26.4):** Chrome, Edge, Firefox, Safari (latest 2 major versions)  
**Performance Targets (PRD §26.1):** Dashboard `< 3s`, Dynamic Form Render `< 2s`, Calculation feedback near-instantaneous

*(Canonical diagram file: [FRONTEND_ARCHITECTURE.mmd](file:///c:/Users/DELL/Downloads/invoiceApp/docs/diagrams/FRONTEND_ARCHITECTURE.mmd))*

---

## 1. Frontend Architecture Diagram

```mermaid
flowchart TB
    Entry["main.tsx -> ThemeProvider -> QueryClientProvider -> AuthProvider -> RouterProvider"]
    Shell["AppShell (Role-Aware Sidebar + Top Header + Breadcrumbs)"]
    Pages["Feature Pages (Lazy-Loaded via React.lazy)"]
    DynEngine["Dynamic Form & Template Engine\n(Schema Interpreter, Predicate Evaluator, Debounced Calc Sync)"]
    UIKit["Design System & Reusable Components\n(DataTable, CurrencyInput, StatusChip, FileUploader, PdfViewer)"]
    API["Typed API Client (Axios + Refresh Token Interceptor + Zod Response Parsing)"]

    Entry --> Shell --> Pages
    Pages --> DynEngine
    Pages --> UIKit
    DynEngine --> API
    UIKit --> API
```

---

## 2. Design System & Theme Architecture (PRD §19.3 & §26.4)

### 2.1 MUI Theme Configuration
- **Light & Dark Modes**: Persisted per user in `users.preferences.themeMode` and synchronized via `ThemeModeContext`.
- **Configurable Accent Color**: Loaded from `company_settings` or user preferences (`primary.main`), validated to maintain **WCAG 2.1 AA contrast ratio (>= 4.5:1 for normal text, >= 3:1 for UI components)**.
- **Typography**: Clean geometric/humanist sans-serif (`Inter` / `Roboto` with fallback stack) plus tabular numerals (`font-variant-numeric: tabular-nums`) on all currency, quantity, GST, and invoice number columns.
- **Currency & Locale Formatting**: `Intl.NumberFormat('en-IN')` for INR (`₹1,23,456.00`) and dynamic currency formatting for multi-currency invoices (`USD`, `GBP`, `EUR`).

### 2.2 Accessibility & Responsive Behavior (PRD §26.4)
- **Keyboard Navigation**: Full Tab/Shift+Tab order, `Ctrl/Cmd+K` global search, arrow navigation in repeater tables, `Esc` to close drawers/modals, `aria-live="polite"` announcements for dynamic calculation updates and conditional field appearance.
- **Screen-Reader-Friendly Forms**: Every dynamic field binds `id`, `aria-describedby` (help text + validation error), and `aria-required`.
- **Responsive Breakpoints**:
  - `xs/sm` (`< 900px`): Collapsible drawer sidebar, stacked form sections, card-based mobile invoice list fallback, sticky bottom action bar on forms.
  - `md` (`900px–1200px`): Mini-variant (icon-only) sidebar, 2-column form grids, horizontal scroll on wide repeater tables.
  - `lg/xl` (`> 1200px`): Persistent 260px sidebar, split-pane Template Builder (Canvas + Property Inspector), side-by-side Form + Live Summary Dock.

---

## 3. Navigation, Sidebar, Header & Page Hierarchy

### 3.1 Application Shell
- **Top Header (64px)**:
  - Left: Mobile drawer toggle + Company Logo/Name badge + Dynamic Breadcrumbs.
  - Center: Global Quick Search (`Ctrl+K`) searching invoices, customers, products, and templates (filtered by user permissions).
  - Right: **Quick Create Invoice** CTA (if permitted), **Notification Bell** (with unread badge & popover), **Theme Toggle** (Light/Dark), **User Avatar Menu** (Profile, Preferences, Active Sessions, Logout).
- **Role-Aware Sidebar**: Items are rendered **only** if the user's effective `permissions` include the required capability (hidden in UI, and strictly enforced on backend):
  1. **Dashboard** (`/dashboard`) — All roles (content adapts per role)
  2. **Invoices** (`/invoices`) — Admin, Accounts Mgr, Employee
     - Create Invoice (Gallery) (`/invoices/new`)
     - All / Permitted Invoices (`/invoices`)
     - Credit & Debit Notes (`/invoices/notes`) — Admin, Accounts Mgr
     - Recurring Schedules (`/invoices/recurring`) — Admin, Accounts Mgr
  3. **Templates** (`/templates`) — All roles (Gallery), Admin & Template Mgr (Builder & Categories)
     - Template Gallery (`/templates`)
     - Template Builder (`/templates/builder/new`, `/templates/:id/edit`)
     - Template Categories (`/templates/categories`)
  4. **Customers** (`/customers`) — Admin, Accounts Mgr, Employee (scoped)
  5. **Products & Services** (`/products`) — Admin, Accounts Mgr, Employee (no cost price)
  6. **Payments** (`/payments`) — Admin, Accounts Mgr
  7. **Reports & Analytics** (`/reports`) — Admin, Accounts Mgr
  8. **Administration** (`/admin/*`) — Company Administrator
     - Employees & Roles (`/admin/employees`, `/admin/roles`)
     - Company Profile (`/admin/company`)
     - Invoice, Tax & Numbering Settings (`/admin/settings`)
     - Audit Logs (`/admin/audit-logs`)

### 3.2 Role-Based Dashboards (PRD §6 & §20)

| Role | Primary Dashboard KPIs & Widgets | Quick Actions |
|---|---|---|
| **Company Administrator** | Total Employees, Published/Draft Templates, Total Invoices, Monthly Invoice Value, Payments Received, Outstanding Amount, Overdue Invoices, GST Summary, PDF Storage Usage, Recent System Audit Events | Create Invoice, Invite Employee, New Template, Company Settings, View Reports |
| **Template Manager** | Total Templates, Published vs Draft vs Archived counts, Most Used Templates, Recent Template Versions, Pending Draft Reviews | Create Template, Smart Template Import, Browse Gallery, Manage Categories |
| **Accounts Manager** | Total Invoiced Amount, Payments Received, Outstanding Receivables, Overdue Invoices (count & value), Monthly GST Summary (CGST/SGST/IGST), Paid vs Unpaid Chart, Top Customers | Create Invoice, Record Payment, Add Customer, Add Product, Export GST/Sales Report |
| **Employee / Invoice Operator** | My Invoices Generated, My Drafts Pending Finalization, My Recent Issued Invoices, Available Published Templates count | Create Invoice, Resume Draft, Browse Templates, View Permitted Customers |

All dashboards support **PRD §6.4 filters**: `Today`, `Last 7 Days`, `Last 30 Days`, `This Month`, `Previous Month`, `Financial Year`, and `Custom Date Range`.

---

## 4. Complete Screen Inventory Across All Four Roles

| Route | Screen Name | Admin | Template Mgr | Accounts Mgr | Employee |
|---|---|:---:|:---:|:---:|:---:|
| `/login` | Login (Email/Password + Optional Google OAuth) | Public | Public | Public | Public |
| `/forgot-password`, `/reset-password` | Password Recovery | Public | Public | Public | Public |
| `/dashboard` | Role-Adaptive Dashboard | Yes | Yes | Yes | Yes |
| `/templates` | Invoice Template Gallery (11 Categories) | Yes | Yes | Yes | Yes (Published only) |
| `/templates/builder/new` & `/:id/edit` | **Dynamic Template Builder** | Yes | Yes | — | — |
| `/templates/:id/versions` | Template Version History & Rollback | Yes | Yes | — | — |
| `/templates/categories` | Template Category Manager | Yes | Yes | — | — |
| `/invoices/new` | Select Template -> **Dynamic Invoice Form** | Yes | Preview Test | Yes | Yes |
| `/invoices` | Invoice List & Filters | All | — | All | Permitted |
| `/invoices/:id/edit` | Resume Draft in Dynamic Form | Yes | — | Yes | Own Drafts |
| `/invoices/:id/preview` | **Invoice Preview & PDF Actions** | All | — | All | Permitted |
| `/invoices/notes` | Credit Notes & Debit Notes | Yes | — | Yes | — |
| `/invoices/recurring` | Recurring Invoice Schedules | Yes | — | Yes | — |
| `/customers` & `/customers/:id` | Customer Master & Ledger / CSV Import | Yes | — | Yes | Scoped View/Add |
| `/products` | Product & Service Catalog (Cost Guarded) | Yes | Read (No Cost) | Yes | Read (No Cost) |
| `/payments` | **Payment Dashboard & Receipts** | Yes | — | Yes | — |
| `/reports` | Reports & Analytics + Export | Yes | — | Yes | — |
| `/admin/employees` | Employee Management & Invites | Yes | — | — | — |
| `/admin/roles` | Role & Permission Matrix Configurator | Yes | — | — | — |
| `/admin/company` | Central Company Profile & Branches | Yes | — | — | — |
| `/admin/settings` | Invoice, Numbering, Tax & Notification Settings | Yes | — | — | — |
| `/admin/audit-logs` | Immutable Audit Log Viewer | Yes | — | Scoped | — |
| `/settings/profile` | Personal Profile, Theme, Sessions, Password | Yes | Yes | Yes | Yes |

---

## 5. Detailed Specifications for Priority Screens

### 5.1 Dynamic Template Builder (`/templates/:id/edit`)
Four-tab studio with a persistent **Top Action Bar** (Template Name, Draft/Published Badge, Preview Form, Preview PDF, Save Draft, Publish):
1. **Tab 1 — Layout & Appearance Editor**:
   - Left Panel: Draggable element palette (`Text`, `Dynamic Placeholder`, `Image/Logo`, `Product Table`, `Shape/Line`, `Header/Footer`, `Page Number`, `QR Block: UPI / Invoice Ref / Website / E-Invoice`).
   - Center Canvas: WYSIWYG A4/A5/Letter/Custom multi-page paper canvas with snap guides, margin overlays, zoom (50%–200%), and optional uploaded background design layer (or Smart Template Import overlay).
   - Right Inspector: Font family (Unicode-safe), size, weight, color, alignment, border, padding, coordinates, and `pdfElementId`.
2. **Tab 2 — Form Sections & Dynamic Fields**:
   - Ordered section accordion (`Standard` vs `Repeater` section).
   - Field editor drawer supporting all **10 field types**, `fieldKey` uniqueness validation, required/optional, default value, min/max/regex, read-only, `includeInPdf`, `includeInCalc`.
   - **Conditional Visibility Builder**: Visual `AND/OR` rule builder (`field`, `operator`, `value`) without code.
   - **Repeater Column Configurator**: Toggle/reorder columns (product lookup, description, HSN/SAC, qty, unit, price, discount, GST %, taxable, tax, line total) and custom columns.
3. **Tab 3 — Calculation Rules**:
   - Ordered calculation list with formula type (`ARITHMETIC`, `SUM_REPEATER`, `GST_ENGINE`, `CONDITIONAL`), input field selector, **Safe Expression Editor** (autocomplete for variables & math functions `SUM`, `MIN`, `MAX`, `ROUND`, `IF` — rejects invalid syntax), precision, rounding mode (`HALF_UP`, `CEIL`, `FLOOR`), tax treatment, and execution order validation.
4. **Tab 4 — Field-to-PDF Mapping & Pre-Publish Checklist**:
   - Split view linking each form field / calculated output / company field (`sourceKey`) to a canvas `pdfElementId`.
   - Live checklist blocking **Publish** if required mappings (`company_name`, `customer_name`, `invoice_number`, `invoice_date`, `grand_total`) or calculation DAG checks fail.

### 5.2 Dynamic Invoice Form (`/invoices/new?templateId=...`)
- **Two-Column Desktop Layout**:
  - Left/Main (8 cols): Schema-driven sections rendered dynamically from `GET /api/templates/:id/form-schema`.
  - Right Sticky Dock (4 cols): Live **Calculation & GST Breakdown Card** (Subtotal, Item/Invoice Discounts, Taxable Value, CGST/SGST or IGST/UTGST split by tax slab, Shipping/Charges, Rounding, Grand Total, Amount in Words) + **Save Draft** / **Preview & Finalize** buttons.
- **Autofill Flows**:
  - Company details auto-populated on mount from `company_settings`.
  - Customer combobox searches `/api/customers` and populates GSTIN, PAN, billing/shipping addresses, and Place of Supply state.
  - Repeater product lookup searches `/api/products` and populates description, HSN/SAC, unit, selling price, and GST rate (never exposing `cost_price`).
- **Draft Persistence**: Explicit **Save Draft** button + optional dirty-state warning on navigation; drafts allow incomplete required fields.

### 5.3 Invoice Preview (`/invoices/:id/preview`)
- **Top Toolbar**: Document Status badge (`DRAFT`, `FINALIZED`, `ISSUED`, `CANCELLED`), Payment Status badge (`UNPAID`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `OVERPAID`), Zoom controls (`Fit Width`, `75%`, `100%`, `125%`), Page Navigator (`Page 1 of N`), Print button, Download PDF, Email Invoice, WhatsApp Share (deep link / integration), Duplicate, Finalize (if Draft), Record Payment (if Issued & Unpaid/Partial), Create Credit/Debit Note, Cancel/Void.
- **Viewport**: Renders either live HTML preview (for Drafts) or signed-URL embedded PDF viewer (for Issued invoices) with fallback download link.

### 5.4 Payment Dashboard (`/payments`)
- **KPI Strip**: Total Collected (Period), Total Outstanding, Overdue Amount, Partially Paid Count.
- **Tabs**: `All Payments`, `Outstanding & Overdue Invoices`, `Payment Methods Summary`.
- **Record Payment Drawer**: Select invoice -> shows Grand Total, Paid So Far, Remaining Balance -> enter Amount, Payment Date, Method (`Cash`, `UPI`, `Bank Transfer`, `Card`, `Cheque`, custom), Transaction Reference, Notes -> submits `POST /api/invoices/:id/payments` -> instant receipt download/email action.

---

## 6. Reusable Components, Forms, Tables & State Handling

### 6.1 Shared Component Library (`src/shared/components/`)
- `ServerDataTable`: MUI DataGrid/Table wrapper with server-side pagination, sorting, column visibility, CSV/Excel export trigger, and empty/error states.
- `DynamicFieldFactory`: Maps backend `FieldDefinition` to controlled MUI inputs.
- `ConditionEvaluator`: Pure TS helper evaluating `visibilityRule` against React Hook Form `watch()` values.
- `StatusBadge`: Semantic color-coded chips for Document Status and Payment Status.
- `ConfirmActionDialog`: Requires typed confirmation or reason input for destructive/irreversible actions (`Cancel/Void Invoice`, `Archive Template`, `Deactivate Employee`).
- `SignedFileUpload`: Validates MIME type & size client-side before requesting upload.

### 6.2 Loading, Error & Optimistic States
- **Skeleton Loaders**: Match exact layout of Dashboard KPIs, Template Cards, and Dynamic Form sections to prevent layout shift.
- **Debounced Calculation Indicator**: Subtle inline spinner in the Summary Dock during the 200ms `POST /api/templates/:id/calculate` round-trip; Finalize button stays disabled until latest calculation settles.
- **Error Handling**: API validation errors (`422`) map server `fieldPath` directly into React Hook Form `setError()`; `403` renders a clear Permission Denied card; `5xx` provides retry CTA with correlation `requestId`.
