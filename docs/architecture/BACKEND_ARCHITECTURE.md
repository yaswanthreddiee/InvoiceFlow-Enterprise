# Backend Architecture — Dynamic Invoice Generator & Business Management System

**Runtime & Framework:** Node.js (LTS 20+), Express.js, TypeScript (Strict), Zod, `decimal.js`, Playwright (Chromium)  
**Architecture Style:** Modular Monolith (`src/modules/*`) + Out-of-Process Background Worker (`src/worker/`)  
**Scope:** Single-company internal system (no multi-tenant SaaS overhead)

*(Canonical diagram file: [BACKEND_ARCHITECTURE.mmd](file:///c:/Users/DELL/Downloads/invoiceApp/docs/diagrams/BACKEND_ARCHITECTURE.mmd))*

---

## 1. Backend Architecture Diagram

```mermaid
flowchart TB
    Middleware["Express Pipeline\n(Helmet, CORS, Rate Limiter, Request ID, AuthN, RBAC Guard)"]
    Modules["14 Domain Modules\n(auth, employees, company, templates, dynamic-forms, calculations,\ninvoices, pdf, customers, products, payments, reports, notifications, audit)"]
    Shared["Shared Infrastructure\n(PostgreSQL TX Manager, Safe AST Engine, Decimal GST Engine,\nGCS/S3 Adapter, Job Queue Dispatcher, Crypto)"]
    Worker["Background Worker Process\n(Playwright PDF Renderer, Email/SMS/WhatsApp, Bulk Export, Recurring Cron)"]

    Middleware --> Modules --> Shared
    Shared -->|Enqueue| Worker
```

---

## 2. Express Request Lifecycle & Cross-Cutting Layers

1. **Security & Parsing Middleware**: `helmet()`, strict CORS allowlist, `express.json({ limit: '2mb' })`, `cookie-parser`, correlation `X-Request-Id`, input sanitization (XSS/control-char stripping on text fields), and Redis/memory-backed **rate limiting** (stricter on `/api/auth/login` and `/api/auth/forgot-password`).
2. **Authentication Middleware (`requireAuth`)**: Validates short-lived Access JWT (Bearer or HttpOnly cookie), verifies `users.status === 'ACTIVE'` and session validity.
3. **RBAC Permission Guard (`requirePermission(code)`)**: Resolves effective permissions (`role_permissions` merged with `user_permissions` overrides) and rejects unauthorized requests with `403 Forbidden` + audit log entry.
4. **Validation (`validateRequest(zodSchema)`)**: Validates `params`, `query`, and `body` before entering controllers.
5. **Global Error Handler**: Maps `AppError` subclasses (`ValidationError 422`, `UnauthorizedError 401`, `ForbiddenError 403`, `NotFoundError 404`, `ConflictError 409`) to standardized JSON envelopes without leaking stack traces in production.

---

## 3. Domain Modules Breakdown (All 14 PRD §22.2 Modules)

| Module | Controllers | Services | Validation | DB Dependencies |
|---|---|---|---|---|
| **1. `auth`** | `AuthController` | `AuthService`, `SessionService`, `GoogleOAuthService` | Email/password, reset token, strong password rules | `users`, `user_sessions`, `password_reset_tokens`, `audit_logs` |
| **2. `employees`** | `EmployeeController`, `RoleController` | `EmployeeService`, `RbacService` | Unique email & `employee_id`, role existence, no self-lockout | `users`, `roles`, `permissions`, `role_permissions`, `user_permissions`, `audit_logs` |
| **3. `company`** | `CompanyController`, `SettingsController` | `CompanyProfileService`, `BranchService`, `SequenceConfigService` | Valid 15-char GSTIN, 10-char PAN, IFSC, UPI ID, valid paper/rounding defaults | `company_settings`, `branches`, `invoice_sequences`, `files`, `audit_logs` |
| **4. `templates`** | `TemplateController`, `CategoryController` | `TemplateService`, `TemplatePublishService`, `SmartImportService` | Unique code, valid paper size, AST formula verification, required PDF mappings before publish | `template_categories`, `templates`, `template_versions`, `template_sections`, `template_fields`, `template_calculations`, `template_mappings`, `files` |
| **5. `dynamic-forms`** | `DynamicFormController` | `SchemaCompilerService`, `DynamicValidationService`, `ConditionEvaluator` | Evaluates dynamic field constraints, conditional requirements, GSTIN/PAN/email/mobile rules | `template_versions`, `template_sections`, `template_fields`, `company_settings` |
| **6. `calculations`** | `CalculationController` | `CalculationEngineService`, `GstCalculatorService`, `SafeAstEvaluator`, `AmountInWordsService` | Numeric bounds, non-negative quantities, valid tax rates, DAG cycle detection | `template_calculations`, `company_settings` |
| **7. `invoices`** | `InvoiceController`, `CreditDebitNoteController`, `RecurringController` | `InvoiceService`, `InvoiceFinalizationService`, `NumberingService`, `AdjustmentNoteService`, `RecurringService` | Draft vs Finalize rules, immutable issued guard, valid state transitions | `invoices`, `invoice_items`, `invoice_snapshots`, `invoice_sequences`, `credit_debit_notes`, `credit_debit_note_items`, `recurring_invoice_schedules` |
| **8. `pdf`** | `PdfController` | `PdfRenderService`, `HtmlTemplateCompiler`, `QrCodeService`, `StorageService` | Template snapshot integrity, private bucket access control | `invoices`, `invoice_snapshots`, `payments`, `files`, `company_settings` |
| **9. `customers`** | `CustomerController` | `CustomerService`, `CustomerCsvService` | GSTIN/PAN/PIN validation, duplicate code/GSTIN checks, safe CSV parsing | `customers`, `invoices` |
| **10. `products`** | `ProductController` | `ProductService`, `ProductCsvService` | Unique SKU, valid HSN/SAC, `cost_price` stripped for users lacking `products:read_cost` | `products` |
| **11. `payments`** | `PaymentController` | `PaymentService`, `ReceiptService` | Invoice must be `ISSUED`, positive amount, valid payment method | `payments`, `invoices`, `files`, `audit_logs` |
| **12. `reports`** | `ReportsController` | `SalesReportService`, `GstReportService`, `OutstandingReportService`, `ExportService` | Date range validation, RBAC scope filtering (All vs Own) | `invoices`, `invoice_items`, `payments`, `credit_debit_notes`, `customers`, `products` |
| **13. `notifications`** | `NotificationController` | `NotificationDispatcher`, `EmailAdapter`, `SmsWhatsAppAdapter` | Consent & channel preference checks | `notifications`, `users` |
| **14. `audit`** | `AuditController` | `AuditLogService` | Read-only query filters (append-only table) | `audit_logs` |

---

## 4. Core Engine Implementations

### 4.1 Safe Arithmetic Expression Engine (`SafeAstEvaluator`)
**Hard Security Constraint (PRD §10.5 & Prompt §11):** Never use `eval()`, `new Function()`, `vm.runInNewContext()`, or arbitrary JavaScript execution for template calculations.

Design:
1. **Tokenizer (Lexer)**: Accepts only numbers, field identifiers (`[a-zA-Z_][a-zA-Z0-9_.]*`), arithmetic operators (`+`, `-`, `*`, `/`), comparisons (`==`, `!=`, `>`, `>=`, `<`, `<=`), logical (`AND`, `OR`, `NOT`), parentheses, and whitelisted function names (`SUM`, `AVG`, `MIN`, `MAX`, `ROUND`, `FLOOR`, `CEIL`, `ABS`, `IF`).
2. **Recursive-Descent Parser**: Produces a typed JSON AST (`BinaryOpNode`, `FuncCallNode`, `IdentifierNode`, `LiteralNode`).
3. **Static Analyzer (at Template Save/Publish)**:
   - Verifies all referenced variables exist in `template_fields`, `company_settings`, or preceding `template_calculations`.
   - Runs **Kahn's Topological Sort** on dependencies; rejects cyclic formulas (`422`).
4. **Evaluator**: Walks the AST using **`decimal.js`** (`Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP })`) so every intermediate result is exact decimal arithmetic. Division by zero returns a controlled `CalculationError`.

### 4.2 Authoritative Pricing & Indian GST Calculation Engine
Executed on the backend during `/calculate`, Draft save, and **mandatory** re-verification on `/finalize`:
1. **Line-Item Calculation**:
   - `gross = qty * unit_price`
   - `item_discount`: `FIXED` (`discount_value`) or `PERCENT` (`gross * discount_value / 100`), capped at `gross`.
   - **Tax-Exclusive**: `taxable = gross - item_discount`; `tax = taxable * gst_rate / 100`.
   - **Tax-Inclusive**: `net_line = gross - item_discount`; `taxable = net_line / (1 + gst_rate / 100)`; `tax = net_line - taxable`.
2. **GST Tax Treatment Rules (PRD §10.2 & §21.3)**:
   - `EXEMPT` / `NIL_RATED` / `NON_GST`: `tax = 0`.
   - **Foreign Currency** (`currency_code != 'INR'`): Does **not** automatically inherit domestic GST; applies tax only when explicitly configured (e.g., Export with IGST vs LUT zero-rated).
   - **Intra-State** (`origin_state_code === place_of_supply_code`):
     - Standard State: `CGST = tax / 2`, `SGST = tax / 2` (half-up to 2 decimals, adjusting 1-paisa remainder cleanly if needed).
     - Union Territory (configured UT codes without legislature): `CGST = tax / 2`, `UTGST = tax / 2`.
   - **Inter-State** (`origin_state_code !== place_of_supply_code`): `IGST = tax`.
   - **Reverse Charge (`is_reverse_charge = true`)**: Tax breakdown is computed and displayed for statutory reporting, while invoice `grand_total` payable by recipient excludes reverse-charge tax per GST rules (configurable flag).
3. **Invoice-Level Discounts, Charges & Rounding**:
   - Supports invoice-level fixed/percentage discounts, shipping/handling charges, configurable rounding (`NONE`, `NEAREST_RUPEE`, `CEIL`, `FLOOR`), and Indian numbering **Amount in Words** (`Rupees One Lakh Twenty-Three Thousand Four Hundred Fifty-Six and Paise Fifty Only`).

### 4.3 Concurrency-Safe Invoice Numbering & Immutable Finalization
Inside one PostgreSQL `READ COMMITTED` transaction:
1. Acquire row-level lock:
   ```sql
   SELECT * FROM invoice_sequences
   WHERE sequence_key = $1 AND is_active = true
   FOR UPDATE;
   ```
2. Check reset rule (`FINANCIAL_YEAR` Apr 1–Mar 31, `CALENDAR_YEAR`, `MONTHLY`, `NEVER`). If the period rolled over, reset counter to `starting_number`.
3. Format string, e.g., `${prefix}${fy}${paddedNumber}${suffix}` -> `INV/2026-27/0001`.
4. Increment `next_number` in `invoice_sequences`.
5. Update `invoices` to `document_status = 'ISSUED'`, write immutable `invoice_snapshots`, write `audit_logs`, and `COMMIT`.
If any error occurs, PostgreSQL rolls back the lock and counter—**zero gaps, zero duplicate numbers**.

### 4.4 PDF Rendering Engine (`pdf` Module & Worker)
1. **Source of Truth**: Always reads from `invoice_snapshots` + `template_version_snapshot`, never from live mutable `customers`, `products`, or `company_settings`.
2. **HTML/CSS Compiler**:
   - Binds `template_mappings` into the layout HTML structure.
   - Generates inline SVG QR codes (`qrcode` library) clearly labeled by type: **UPI Payment QR** (`upi://pay?pa=...&am=...`), **Invoice Reference QR**, **Business Website QR**, or **Statutory E-Invoice QR** (when IRN is present).
   - Embeds local WOFF2 Unicode fonts (`Noto Sans`, `Noto Sans Devanagari`, `Noto Sans Telugu`) via `@font-face` so Hindi, Telugu, and `₹` symbols render identically across Linux/Docker containers.
   - Applies CSS `@page` sizes (`A4`, `A5`, `Letter`, or custom mm), `thead { display: table-header-group; }` for repeating headers, and `break-inside: avoid` on summary/signature blocks.
3. **Playwright Chromium Pool**: Worker maintains a warm Chromium browser instance with isolated `BrowserContext` per job (`page.setContent(html, { waitUntil: 'networkidle' })`, `page.pdf({ printBackground: true })`), achieving `< 5s` typical PDF generation.
4. **Private Cloud Storage**: Uploads PDF to private GCS/S3 bucket under `invoices/{year}/{month}/{invoice_id}-v{pdf_version}.pdf` and serves access exclusively via short-lived signed URLs (`<= 300s`) or authenticated API streaming.

### 4.5 Background Job Processing
- **Queue Abstraction (`JobQueuePort`)**:
  - **Standard Production**: BullMQ + Redis (retries with exponential backoff, dead-letter tracking, concurrency limits for Chromium memory safety).
  - **Minimal Deployment (No Redis)**: PostgreSQL `background_jobs` table polled with `SELECT ... FOR UPDATE SKIP LOCKED`.
- **Job Types**: `GENERATE_INVOICE_PDF`, `GENERATE_PAYMENT_RECEIPT_PDF`, `SEND_NOTIFICATION`, `PROCESS_BULK_EXPORT`, `RUN_RECURRING_INVOICES` (cron), `SMART_TEMPLATE_ANALYZE`.
