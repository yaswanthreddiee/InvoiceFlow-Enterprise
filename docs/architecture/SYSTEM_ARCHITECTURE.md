# System Architecture — Dynamic Invoice Generator & Business Management System

**Document Version:** 1.0 (Derived from PRD v1.1)  
**Product Scope:** Single-company internal business application (India-first, Indian GST compliant, responsive web primary platform, Android-ready REST APIs)  
**Architecture Style:** Modular Monolith with Asynchronous Worker Pool

---

## 1. Executive Product Analysis (PRD v1.1 Synthesis)

### 1.1 Core Product Principle
> *"Create a template once. Configure its fields and calculations. Generate unlimited invoices using the same template without changing application code."*

The system is a centralized, **single-company internal invoice generation and business management platform**—explicitly **not** a multi-tenant SaaS or public marketplace. There is no SaaS tenant isolation, subscription billing, or public self-registration.

### 1.2 Business & Functional Requirements Summary

| PRD Section | Area | Key Requirements |
|---|---|---|
| **§1–§2** | Vision & Roles | Single-company internal tool; 4 roles (**Company Administrator**, **Template Manager**, **Accounts Manager**, **Employee / Invoice Operator**); admin-configurable permissions enforced on backend; public self-registration disabled by default. |
| **§3–§4** | Auth & Employees | Email/password login, forgot/reset password, email verification where required, secure logout & session management, optional Google OAuth; employee fields (name, email, mobile, employee ID, department, designation, role, status). |
| **§5** | Company Profile | Central company profile (name, registered name, logo, address, state, PIN, GSTIN, PAN, contact, bank/IFSC/UPI, signatory + digital signature image) auto-populating templates; optional multi-branch extension. |
| **§6 & §20** | Dashboard & Admin Overview | Role-based KPIs (total invoices, invoiced amount, payments received, outstanding, overdue, drafts, monthly value, GST summary, PDF storage usage), quick actions, recent invoices, preset + custom date filters. |
| **§7** | Template Gallery | 11 categories (GST Tax, Sales, Service, Proforma, Purchase, Estimate/Quotation, Payment Receipt, Credit Note, Debit Note, Delivery Challan, General); card preview, GST support badge, paper size, Preview & Use Template; only published templates shown to operators. |
| **§8** | Dynamic Template Builder | No-code builder: upload existing design or build from scratch; layout editor (text, images, logos, tables, shapes, lines, headers/footers, page numbers, multi-page, A4/A5/Letter/custom); 10 field types; validation rules; conditional visibility; repeating product rows; field-to-PDF mappings; draft/publish/versioning/duplication/rollback/archiving. |
| **§9** | Dynamic Form Engine | Fetches template schema, sections (template-specific, not hardcoded), validation, conditional logic, repeaters, defaults, calculations; autofill from company profile, customers, products, prior invoices; frontend + backend validation; draft save/resume/preview. |
| **§10** | Pricing & GST Engine | Centralized, layout-independent decimal calculation engine; item & invoice discounts (fixed/%), taxable value, CGST/SGST/IGST/UTGST, multi-rate invoices, inclusive/exclusive pricing, exempt/nil-rated/non-GST, reverse charge, place of supply, shipping/handling, rounding, amount in words; **safe arithmetic expressions only (no arbitrary JS)**. |
| **§11** | Preview & PDF Generation | Interactive preview (page nav, zoom, print); full GST particulars, UPI QR, bank details, signature; download/print/share/email/WhatsApp/duplicate; private GCS/S3 storage with signed URLs; embedded Unicode fonts, repeating table headers, auto page breaks. |
| **§12** | Invoice Management | Dual status model: **Document Status** (`Draft`, `Finalized`, `Issued`, `Cancelled/Void`) and **Payment Status** (`Unpaid`, `Partially Paid`, `Paid`, `Overdue`, plus `Overpaid` per §15.3); concurrency-safe configurable numbering (`INV/2026-27/0001`); immutable issued invoices; Credit/Debit notes. |
| **§13–§14** | Customers & Products | Customer master with GSTIN/PAN, billing/shipping addresses, state/PIN, CSV import/export, outstanding balance; Product/Service master with SKU, HSN/SAC, unit, selling price, **restricted cost price**, GST rate, discounts, active/inactive; historical invoices preserve snapshot pricing. |
| **§15** | Payment Tracking | Cash, UPI, bank transfer, card, cheque, configurable methods; multiple partial payments; receipts; reminders; configurable payment instructions (gateway optional/not required for v1). |
| **§16** | Reports & Analytics | Sales, invoice, customer, outstanding, overdue, GST summary, taxable value, product sales, collection, monthly/yearly revenue; charts + employee activity; PDF/CSV/Excel exports respecting permissions; operational disclaimer on GST summaries. |
| **§17–§19** | Team, Notifications, Settings | Employee invite/deactivation/activity; in-app, email, optional SMS/WhatsApp channels with consent preferences; company, invoice, appearance (light/dark, accent) & employee preferences. |
| **§21** | Advanced Features | Smart Template Import (assisted extraction with mandatory review), Recurring Invoices, Multi-Currency (explicit tax treatment, no auto domestic GST), QR Codes (UPI, invoice ref, website, statutory e-invoice), Bulk Operations, Multi-Language (English, Hindi, Telugu + Unicode PDFs), GST E-Invoicing (IRP/IRN/e-way bill readiness). |
| **§25–§26** | Security & NFRs | HTTPS, password hashing, RBAC, sanitization, rate limiting, private cloud storage + signed URLs, audit logs, field encryption, financial integrity; Dashboard < 3s, Dynamic Form < 2s, near-instant calcs, PDF < 5s; Chrome/Edge/Firefox/Safari; WCAG-friendly keyboard/screen-reader accessibility. |

---

## 2. User Roles & Configurable Permission Matrix

Public self-registration is **disabled (`PUBLIC_SIGNUP_ENABLED=false`)**. Accounts are created or invited by a `Company Administrator`. Permissions are stored in PostgreSQL (`roles`, `permissions`, `role_permissions`, `user_permissions`) so the Company Administrator can customize role permissions or grant/revoke per-user overrides without code changes. Every API route enforces permissions on the backend.

### 2.1 Default Role-Permission Matrix

Legend: `Full` = Create/Read/Update/Delete/Action | `Scoped` = Restricted by ownership/department or non-restricted fields | `Read` = View only | `—` = Denied

| Capability / Permission Code | Company Administrator | Template Manager | Accounts Manager | Employee / Invoice Operator |
|---|:---:|:---:|:---:|:---:|
| **Employees & RBAC** (`employees:*`, `roles:manage`) | Full | — | — | — (Self profile only) |
| **Company Profile & App Settings** (`company:manage`, `settings:manage`) | Full | Read (company info for mapping) | Read (company info) | Read (company info) |
| **Audit Logs** (`audit:read`) | Full | — | Read (financial/invoice scope, optional) | — |
| **Templates: View Published** (`templates:read_published`) | Full | Full | Full | Full |
| **Templates: Create / Edit / Duplicate / Preview** (`templates:write`) | Full | Full | — | — |
| **Templates: Publish / Rollback / Archive** (`templates:publish`, `templates:archive`) | Full | Configurable (Default: Publish Yes, Archive Configurable) | — | — |
| **Customers: View / Search** (`customers:read`) | Full | — | Full | Scoped (permitted customers) |
| **Customers: Create / Edit / Import / Export / Archive** (`customers:write`) | Full | — | Full | Configurable (Default: Create/Edit optional, No Archive/Export) |
| **Products: View Selling Details** (`products:read`) | Full | Read (for template test/mapping) | Full | Full |
| **Products: View Restricted Cost Price** (`products:read_cost`) | Full | — | Full (Configurable) | — (Strictly hidden) |
| **Products: Create / Edit / Import / Archive** (`products:write`) | Full | — | Full | — |
| **Invoices: Create Draft / Edit Own Draft** (`invoices:write_draft`) | Full | — | Full | Full |
| **Invoices: Finalize / Issue** (`invoices:finalize`) | Full | — | Full | Full (for permitted templates) |
| **Invoices: View All vs Permitted** (`invoices:read_all` / `invoices:read_own`) | `read_all` | — | `read_all` | `read_own` (or dept-scoped) |
| **Invoices: Download / Print / Share PDF** (`invoices:pdf`) | Full | — | Full | Full (on permitted invoices) |
| **Invoices: Cancel / Void** (`invoices:cancel`) | Full | — | Full | — (Requires approval/higher role) |
| **Credit Notes / Debit Notes** (`notes:write`, `notes:read`) | Full | — | Full | — |
| **Payments: Record & Generate Receipts** (`payments:write`, `payments:read`) | Full | — | Full | — (Read summary if permitted) |
| **Reports & Financial Exports** (`reports:financial`, `reports:export`) | Full | — | Full | — (Own activity summary only) |
| **Recurring Schedules & Bulk Ops** (`recurring:manage`, `bulk:execute`) | Full | — | Full | — |

---

## 3. Ten Application Modules & Backend Mapping

| # | Application Module (Prompt & PRD §3) | Backend Sub-Modules (PRD §22.2) | Primary Responsibilities |
|---|---|---|---|
| **1** | Authentication & Employee Management | `auth`, `employees` | Credentials login, password reset, email verification, optional Google OAuth, session tokens, employee CRUD, role & permission matrix management. |
| **2** | Dashboard & Company Profile Management | `company`, `reports` (KPI queries) | Single central company profile (GSTIN, logo, bank/UPI, signature), optional branches, role-adaptive dashboard stats, quick actions, date filters. |
| **3** | Invoice Template Gallery & Dynamic Template Builder | `templates` | 11 categories, gallery cards, visual layout editor, 10 dynamic field types, conditional rules, repeater configs, field-to-PDF mappings, versioning, publish/rollback/archive, Smart Template Import (Phase 7). |
| **4** | Dynamic Form Generation Engine | `dynamic-forms` | Compiles published `template_version` into a JSON UI schema, resolves sections, defaults, company/customer/product autofill, conditional visibility, and validates inputs. |
| **5** | Pricing & GST Calculation Engine | `calculations` | Layout-independent `Decimal` arithmetic engine, safe AST expression evaluator, discounts, CGST/SGST/IGST/UTGST, inclusive/exclusive tax, rounding, amount-in-words, multi-currency explicit tax. |
| **6** | Invoice Preview & PDF Generation | `pdf` | Compiles immutable invoice snapshot + template HTML/CSS layout + mappings + UPI/invoice QR codes; renders PDF via Playwright/Chromium; stores privately in GCS/S3; issues signed download URLs. |
| **7** | Invoice, Customer & Product Management | `invoices`, `customers`, `products` | Draft/Finalized/Issued/Cancelled lifecycle, concurrency-safe numbering, immutable snapshots, Credit/Debit Notes, recurring schedules, customer & product CRUD + CSV import/export, restricted cost price guard. |
| **8** | Payment Tracking | `payments` | Manual & multi-payment recording (Cash/UPI/Bank/Card/Cheque), partial/paid/overpaid status recalculation, payment history, payment receipt PDFs, overdue tracking & reminders. |
| **9** | Reports & Analytics | `reports` | Sales, GST summary, taxable value, outstanding, overdue, product/customer analytics, employee activity; PDF/CSV/Excel exports with RBAC filtering. |
| **10** | Notifications, App Settings, Audit Logs & Security | `notifications`, `company` (settings), `audit` | In-app/email/optional SMS & WhatsApp alerts with consent preferences; invoice/tax/appearance settings; immutable audit trail; rate limiting, encryption, backups. |

---

## 4. Technology Stack & Modular Monolith Rationale

| Layer | Technology | Justification |
|---|---|---|
| **Frontend** | React.js 18+, TypeScript, Material UI (MUI v6), React Router v6, TanStack React Query v5 | Matches PRD §22.1; MUI provides accessible data grids, theming (light/dark + accent), and responsive layout; React Query handles schema/invoice caching and optimistic/debounced calculation sync. |
| **Backend** | Node.js (LTS), Express.js, TypeScript, Zod, `decimal.js` | Matches PRD §22.1; strict TypeScript contracts shared with frontend (`shared/`); `decimal.js` guarantees zero IEEE-754 floating-point drift. |
| **Database** | PostgreSQL 16+ | ACID transactions, `SELECT ... FOR UPDATE` for concurrency-safe invoice numbering, `NUMERIC(18,4)` financial precision, `JSONB` for immutable snapshots and dynamic field payloads. |
| **PDF Generation** | HTML5/CSS3 + Playwright (Headless Chromium) | Supports CSS Paged Media (`@page`), embedded Unicode fonts (Devanagari/Telugu/Latin), repeating `<thead>` across page breaks, SVG/QR codes, and exact layout fidelity. |
| **Object Storage** | Google Cloud Storage or Amazon S3 (via unified adapter) | Private buckets only; authenticated proxy streaming or short-lived signed URLs; stores logos, signatures, uploaded template designs, invoice PDFs, and payment receipts. |
| **Infrastructure** | Docker, Background Worker Process, Optional Redis (BullMQ) | Modular monolith API + isolated worker container for Playwright PDF rendering, bulk exports, notifications, and recurring invoice cron jobs. Falls back cleanly to a PostgreSQL-backed job table if Redis is omitted in small deployments. |

**Why Modular Monolith?**  
The system serves a **single company** with tightly coupled transactional boundaries (invoice finalization + numbering + calculation validation + snapshot creation + audit logging must occur in one PostgreSQL ACID transaction). A modular monolith avoids distributed transaction complexity and network overhead while preserving strict module boundaries (`src/modules/*`) and allowing the heavy Playwright PDF worker to scale independently.

---

## 5. System Architecture Diagrams

### 5.1 High-Level Architecture
*(Canonical diagram file: [HIGH_LEVEL_ARCHITECTURE.mmd](file:///c:/Users/DELL/Downloads/invoiceApp/docs/diagrams/HIGH_LEVEL_ARCHITECTURE.mmd))*

```mermaid
flowchart TB
    Web["React + TypeScript + MUI\n(Responsive Web App)"] -->|HTTPS REST / Signed URLs| Proxy["Nginx / Reverse Proxy\n(TLS, Headers, Rate Limit)"]
    Android["Future Android App"] -.->|HTTPS REST| Proxy
    Proxy --> API["Express.js Modular Monolith\n(AuthN/RBAC + 14 Domain Modules)"]
    API -->|ACID SQL + Row Locks| PG[("PostgreSQL\n(Transactional + Snapshots)")]
    API -->|Optional Cache & Rate Limit| Redis[("Redis (Optional)")]
    API -->|Enqueue PDF / Email / Bulk| Queue["BullMQ / DB Job Queue"]
    Queue --> Worker["Playwright Chromium Worker\n& Notification Worker"]
    Worker -->|Private Upload| Storage[("GCS / Amazon S3\n(Private Bucket)")]
    API -->|Signed URLs / Asset Upload| Storage
```

### 5.2 Component Interaction Diagram (Invoice Creation to PDF Delivery)

```mermaid
flowchart LR
    Gallery["Template Gallery UI"] -->|1. Select Template| SchemaAPI["GET /templates/:id/form-schema"]
    SchemaAPI --> FormEng["Dynamic Form Engine"]
    FormEng -->|2. Load Active Version + Autofill| FormUI["Dynamic Invoice Form"]
    FormUI -->|3. Input Change (Debounced)| CalcAPI["POST /templates/:id/calculate"]
    CalcAPI --> CalcEng["Pricing & GST Engine\n(Decimal.js + Safe AST)"]
    CalcEng -->|4. Totals & Tax Split| FormUI
    FormUI -->|5. Finalize| FinalAPI["POST /invoices/:id/finalize"]
    FinalAPI --> InvSvc["Invoice Service\n(TX: Sequence Lock + Snapshot + Audit)"]
    InvSvc --> PG[("PostgreSQL")]
    InvSvc -->|6. Enqueue Render| PDFWorker["Playwright PDF Worker"]
    PDFWorker --> Store[("Private GCS/S3")]
    PDFWorker -->|7. Update files & notify| PG
```

---

## 6. Dynamic Template Engine Architecture (Core Subsystem)

The Dynamic Template Engine enables administrators and template managers to build, version, test, and publish complete invoice workflows with **zero application code changes**.

### 6.1 Architectural Separation of Concerns
1. **Template Metadata (`templates`)**: Identity, category, status, active published version pointer, role visibility.
2. **Template Version (`template_versions`)**: Immutable once published. Holds paper size, margins, multi-page HTML/CSS layout tree, theme styling, and optional numbering override.
3. **Sections & Fields (`template_sections`, `template_fields`)**: Defines the input form structure, all 10 PRD field types, validation rules, conditional visibility predicates, and repeating table columns.
4. **Calculation Rules (`template_calculations`)**: Ordered, layout-independent formulas evaluated by a **Safe Arithmetic AST Evaluator** (no `eval()`, `new Function()`, or arbitrary JS).
5. **PDF Field Mappings (`template_mappings`)**: Binds `source_key` (dynamic field, calculated output, company profile field, or system field) to `pdf_element_id` / coordinates / format pattern in the layout.

### 6.2 Supported Dynamic Field Types (PRD §8.3)
1. `text` / `textarea`: Labels, names, terms, long descriptions.
2. `number`: Quantities, rates, discounts, custom numeric charges.
3. `email` / `phone`: Contact fields with RFC/E.164 format validation.
4. `address` / `date`: Structured multi-line addresses and ISO dates.
5. `dropdown` / `radio` / `checkbox`: Static option lists or catalog-backed selections.
6. `gstin` / `pan`: Built-in Indian regex + GSTIN state-code/checksum validation.
7. `repeater`: Dynamic multi-row product/service table with configurable columns.
8. `file` / `image`: Supporting documents, custom logos, or signatures stored privately in GCS/S3.
9. `calculated`: Read-only UI field bound to a `template_calculations` rule.
10. `hidden`: System-populated values (e.g., `company_state_code`, `branch_id`, `template_version_id`).

### 6.3 Realistic Template Configuration JSON Example

Below is the canonical compiled configuration payload stored across `template_versions`, `template_sections`, `template_fields`, `template_calculations`, and `template_mappings` and served by `GET /api/templates/:id/form-schema`:

```json
{
  "templateId": "7f3c9d10-4b82-4e9a-9f11-2a8d3c1e0001",
  "templateCode": "GST_TAX_INV_STD",
  "name": "Standard B2B GST Tax Invoice",
  "category": "GST_TAX_INVOICE",
  "versionId": "a12b4c56-7890-4def-8123-456789abcdef",
  "versionNumber": 3,
  "status": "PUBLISHED",
  "paperConfig": {
    "size": "A4",
    "orientation": "portrait",
    "marginsMm": { "top": 12, "right": 12, "bottom": 15, "left": 12 },
    "multiPage": true,
    "repeatTableHeader": true
  },
  "sections": [
    {
      "sectionKey": "customer_info",
      "title": "Customer & Supply Details",
      "sectionType": "STANDARD",
      "displayOrder": 1,
      "fields": [
        {
          "fieldKey": "customer_id",
          "label": "Select Customer",
          "fieldType": "dropdown",
          "isRequired": true,
          "autofillSource": "customers",
          "validationRules": { "mustExist": true }
        },
        {
          "fieldKey": "is_gst_registered",
          "label": "Customer is GST Registered",
          "fieldType": "checkbox",
          "defaultValue": true
        },
        {
          "fieldKey": "customer_gstin",
          "label": "Customer GSTIN",
          "fieldType": "gstin",
          "isRequired": true,
          "visibilityRule": {
            "operator": "AND",
            "conditions": [{ "field": "is_gst_registered", "op": "eq", "value": true }]
          },
          "validationRules": {
            "pattern": "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$",
            "validateChecksum": true
          }
        },
        {
          "fieldKey": "place_of_supply_code",
          "label": "Place of Supply (State)",
          "fieldType": "dropdown",
          "isRequired": true,
          "optionsSource": "indian_states"
        },
        {
          "fieldKey": "enable_shipping",
          "label": "Ship to different address",
          "fieldType": "checkbox",
          "defaultValue": false
        },
        {
          "fieldKey": "shipping_address",
          "label": "Shipping Address",
          "fieldType": "address",
          "isRequired": true,
          "visibilityRule": {
            "operator": "AND",
            "conditions": [{ "field": "enable_shipping", "op": "eq", "value": true }]
          }
        }
      ]
    },
    {
      "sectionKey": "line_items",
      "title": "Products & Services",
      "sectionType": "REPEATER",
      "displayOrder": 2,
      "fields": [
        {
          "fieldKey": "items",
          "label": "Invoice Line Items",
          "fieldType": "repeater",
          "isRequired": true,
          "validationRules": { "minRows": 1, "maxRows": 200 },
          "repeaterColumns": [
            { "key": "product_id", "label": "Item", "type": "product_lookup", "required": false },
            { "key": "item_name", "label": "Description", "type": "text", "required": true, "maxLength": 250 },
            { "key": "hsn_sac", "label": "HSN/SAC", "type": "text", "required": true, "pattern": "^[0-9]{4,8}$" },
            { "key": "quantity", "label": "Qty", "type": "number", "required": true, "min": 0.001 },
            { "key": "unit", "label": "Unit", "type": "text", "defaultValue": "NOS" },
            { "key": "unit_price", "label": "Rate (₹)", "type": "number", "required": true, "min": 0 },
            { "key": "discount_type", "label": "Disc Type", "type": "dropdown", "options": ["NONE", "FIXED", "PERCENT"], "defaultValue": "NONE" },
            { "key": "discount_value", "label": "Disc", "type": "number", "defaultValue": 0, "min": 0 },
            { "key": "gst_rate", "label": "GST %", "type": "dropdown", "options": [0, 5, 12, 18, 28], "defaultValue": 18 },
            { "key": "taxable_amount", "label": "Taxable", "type": "calculated", "readOnly": true },
            { "key": "tax_amount", "label": "GST Amt", "type": "calculated", "readOnly": true },
            { "key": "line_total", "label": "Total", "type": "calculated", "readOnly": true }
          ]
        }
      ]
    },
    {
      "sectionKey": "charges_and_totals",
      "title": "Discounts, Charges & Totals",
      "sectionType": "STANDARD",
      "displayOrder": 3,
      "fields": [
        { "fieldKey": "shipping_charges", "label": "Shipping & Handling (₹)", "fieldType": "number", "defaultValue": 0, "min": 0 },
        { "fieldKey": "payment_mode_pref", "label": "Preferred Payment Mode", "fieldType": "dropdown", "options": ["BANK_TRANSFER", "UPI", "CASH", "CHEQUE"] },
        {
          "fieldKey": "bank_details_note",
          "label": "Bank Transfer Instructions",
          "fieldType": "textarea",
          "isReadOnly": true,
          "autofillSource": "company.bank_details",
          "visibilityRule": {
            "operator": "AND",
            "conditions": [{ "field": "payment_mode_pref", "op": "eq", "value": "BANK_TRANSFER" }]
          }
        },
        { "fieldKey": "grand_total", "label": "Grand Total", "fieldType": "calculated", "isReadOnly": true }
      ]
    }
  ],
  "calculations": [
    {
      "calcKey": "calc_subtotal",
      "formulaName": "Items Subtotal",
      "formulaType": "SUM_REPEATER",
      "outputFieldKey": "subtotal_amount",
      "inputFieldKeys": ["items.taxable_amount"],
      "expressionAst": "SUM(items[].taxable_amount)",
      "executionOrder": 10,
      "decimalPrecision": 2,
      "roundingMode": "HALF_UP"
    },
    {
      "calcKey": "calc_gst_split",
      "formulaName": "Indian GST Tax Split",
      "formulaType": "GST_ENGINE",
      "outputFieldKey": "tax_breakdown",
      "inputFieldKeys": ["company.state_code", "place_of_supply_code", "items", "is_reverse_charge"],
      "expressionAst": "GST_SPLIT(company.state_code, place_of_supply_code, items)",
      "executionOrder": 20,
      "decimalPrecision": 2,
      "roundingMode": "HALF_UP",
      "taxTreatment": "STANDARD_GST"
    },
    {
      "calcKey": "calc_grand_total",
      "formulaName": "Grand Total with Rounding",
      "formulaType": "ARITHMETIC",
      "outputFieldKey": "grand_total",
      "inputFieldKeys": ["subtotal_amount", "total_tax_amount", "shipping_charges"],
      "expressionAst": "ROUND(subtotal_amount + total_tax_amount + shipping_charges, 0)",
      "executionOrder": 30,
      "decimalPrecision": 2,
      "roundingMode": "HALF_UP"
    }
  ],
  "pdfMappings": [
    { "sourceKey": "company.company_name", "pdfElementId": "el_company_name", "pageNumber": 1, "isRequiredMapping": true },
    { "sourceKey": "company.gstin", "pdfElementId": "el_company_gstin", "pageNumber": 1, "isRequiredMapping": true },
    { "sourceKey": "system.invoice_number", "pdfElementId": "el_invoice_no", "pageNumber": 1, "isRequiredMapping": true },
    { "sourceKey": "system.invoice_date", "pdfElementId": "el_invoice_date", "pageNumber": 1, "formatPattern": "DD-MMM-YYYY", "isRequiredMapping": true },
    { "sourceKey": "customer.name", "pdfElementId": "el_bill_to_name", "pageNumber": 1, "isRequiredMapping": true },
    { "sourceKey": "items", "pdfElementId": "el_line_items_table", "pageNumber": 1, "isRequiredMapping": true },
    { "sourceKey": "calc.grand_total", "pdfElementId": "el_grand_total", "pageNumber": 1, "formatPattern": "CURRENCY_INR", "isRequiredMapping": true },
    { "sourceKey": "calc.amount_in_words", "pdfElementId": "el_amount_words", "pageNumber": 1, "isRequiredMapping": true },
    { "sourceKey": "system.upi_qr_svg", "pdfElementId": "el_upi_qr", "pageNumber": 1, "isRequiredMapping": false }
  ]
}
```

### 6.4 How Frontend Renders Forms from Backend Schema
1. User clicks **Use Template** in the Template Gallery (`templates:read_published`).
2. Frontend calls `GET /api/templates/:id/form-schema`.
3. Backend loads the active `PUBLISHED` `template_version` (never unapproved drafts for operators), merges central `company_settings` autofill values, and returns the compiled `FormSchema`.
4. React `DynamicFormRenderer` iterates `sections` sorted by `displayOrder`:
   - Evaluates `visibilityRule` reactively using a deterministic pure TypeScript predicate evaluator (`eq`, `neq`, `in`, `gt`, `lt`, `isEmpty`, `AND`, `OR`).
   - Maps `fieldType` to an accessible Material UI control (`TextField`, `NumericInput`, `GstinInput`, `RepeaterGrid`, `Select`, `DatePicker`, `FileUploader`).
   - Attaches a dynamically constructed **Zod** validation schema matching backend rules.
5. Selecting a saved customer or product autofills fields immediately from cached/fetched master records.
6. Changes to numeric, discount, tax, or repeater inputs trigger a debounced (200 ms) `POST /api/templates/:id/calculate` call so **backend decimal & GST calculations remain authoritative**.
7. Employees can click **Save Draft** (`POST/PUT /api/invoices`) at any time—even with incomplete optional/required fields (draft validation only checks structural types, whereas **Finalize** enforces all required & conditional rules).

### 6.5 Template Lifecycle: Publishing, Versioning, Duplication, Rollback & Archiving
- **Draft Editing**: Editing a published template automatically clones or targets a new `DRAFT` `template_version` (`version_number + 1`) so in-progress edits never disrupt active invoicing.
- **Publishing Validation Gate**: `POST /api/templates/:id/publish` verifies:
  1. All `isRequiredMapping` PDF elements (`company_name`, `customer_name`, `invoice_number`, `invoice_date`, `grand_total`) are mapped.
  2. Every calculation `expressionAst` parses cleanly in the Safe AST Engine with zero circular dependencies (`topological sort`).
  3. At least one valid layout page exists.
  On pass, the version is marked `PUBLISHED` (immutable) and `templates.active_version_id` updates atomically.
- **Historical Preservation**: Every `invoices` row stores `template_version_id` AND `invoice_snapshots.template_version_snapshot`, guaranteeing that invoices issued under v1 remain 100% reproducible even after v2 is published or the template is archived.
- **Duplication & Rollback**: `POST /api/templates/:id/duplicate` clones metadata + latest version as a new `DRAFT` template. Rollback creates a new published pointer (or clones an older version into a new published version `vN+1`) preserving monotonic audit history.
- **Archiving**: Sets `templates.status = 'ARCHIVED'`, hiding it from the Employee Gallery while preserving all historical invoice links.
