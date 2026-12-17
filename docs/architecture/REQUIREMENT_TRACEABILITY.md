# Requirement Traceability Matrix & Architecture Validation

This matrix traces every requirement in **Dynamic_Invoice_Generator_PRD_v1.1.pdf** through the architecture layers and validates completeness before Phase 2 implementation.

---

## 1. End-to-End Requirement Traceability Matrix

| PRD Ref | Requirement Summary | App Module | Frontend Screen / UI | API Endpoint(s) | Backend Service | Database Entity / Table |
|---|---|---|---|---|---|---|
| **§2, §4.3, §17** | 4 User Roles, Admin-Configurable RBAC, No Public Signup | Mod 1: Auth & Employees | `/admin/employees`, `/admin/roles` | `GET/POST/PUT/DELETE /api/employees`, `GET /api/roles`, `PUT /api/roles/:id/permissions` | `EmployeeService`, `RbacService` | `users`, `roles`, `permissions`, `role_permissions`, `user_permissions` |
| **§4.1** | Email/Password Login, Reset, Verify, Logout, Sessions, Optional Google OAuth | Mod 1: Auth & Employees | `/login`, `/forgot-password`, `/reset-password`, `/settings/profile` | `POST /api/auth/login`, `/logout`, `/refresh`, `/forgot-password`, `/reset-password`, `/google` | `AuthService`, `SessionService`, `GoogleOAuthService` | `users`, `user_sessions`, `password_reset_tokens` |
| **§5, §19.1** | Central Company Profile, Logo, GSTIN/PAN, Bank/UPI, Signatory, Optional Branches | Mod 2: Dashboard & Company | `/admin/company` | `GET/PUT /api/company`, `POST /api/files/upload` | `CompanyProfileService`, `BranchService` | `company_settings`, `branches`, `files` |
| **§6, §20** | Role-Based Dashboard KPIs, Quick Actions, Recent Invoices, Date Filters | Mod 2: Dashboard & Company | `/dashboard` | `GET /api/reports/invoices`, `GET /api/invoices`, `GET /api/reports/sales` | `ReportingService`, `InvoiceService` | `invoices`, `payments`, `templates`, `users`, `files` |
| **§7** | Template Gallery, 11 Categories, Cards, Published-Only for Employees | Mod 3: Template Gallery & Builder | `/templates`, `/templates/categories` | `GET /api/templates`, `GET /api/template-categories` | `TemplateService` | `templates`, `template_categories`, `template_versions` |
| **§8.1–§8.8** | No-Code Template Builder: Layout, 10 Field Types, Conditions, Repeaters, PDF Mappings, Versioning, Publish/Rollback/Archive | Mod 3: Template Gallery & Builder | `/templates/builder/new`, `/templates/:id/edit`, `/templates/:id/versions` | `POST/PUT/DELETE /api/templates/:id`, `POST .../duplicate`, `/publish`, `/preview`, `/rollback`, `GET .../versions` | `TemplateService`, `TemplatePublishService`, `SafeAstEvaluator` | `templates`, `template_versions`, `template_sections`, `template_fields`, `template_calculations`, `template_mappings`, `files` |
| **§9** | Dynamic Form Generation, Non-Hardcoded Sections, Autofill, Frontend/Backend Validation, Drafts | Mod 4: Dynamic Form Engine | `/invoices/new`, `/invoices/:id/edit` (`DynamicFormRenderer`) | `GET /api/templates/:id/form-schema`, `POST .../validate`, `POST/PUT /api/invoices` | `SchemaCompilerService`, `DynamicValidationService`, `InvoiceService` | `template_versions`, `template_sections`, `template_fields`, `company_settings`, `customers`, `products`, `invoices` |
| **§10** | Decimal Pricing & GST Engine (CGST/SGST/IGST/UTGST, Multi-rate, Inclusive/Exclusive, Exempt, RCM, Safe Expressions) | Mod 5: Pricing & GST Engine | `CalculationSummaryDock` inside Dynamic Form | `POST /api/templates/:id/calculate`, `POST /api/invoices/:id/finalize` | `CalculationEngineService`, `GstCalculatorService`, `SafeAstEvaluator`, `AmountInWordsService` | `template_calculations`, `invoices`, `invoice_items`, `invoice_snapshots` |
| **§11** | Invoice Preview (Zoom/Page/Print), PDF Generation (Chromium, Unicode, QR, Pagination), Private GCS/S3 Signed URLs, Share | Mod 6: Preview & PDF | `/invoices/:id/preview` | `GET /api/invoices/:id/pdf`, `POST /api/invoices/:id/share` | `PdfRenderService`, `HtmlTemplateCompiler`, `QrCodeService`, `StorageService` | `invoice_snapshots`, `files`, `invoices` |
| **§12.1–§12.5** | Dual Statuses, Filters, Duplicate, Cancel/Void, Credit/Debit Notes, Concurrency-Safe Numbering | Mod 7: Invoice, Customer & Product Mgmt | `/invoices`, `/invoices/notes`, `/admin/settings` | `GET/POST/PUT /api/invoices`, `POST .../finalize`, `/cancel`, `/duplicate`, `/credit-notes`, `/debit-notes`, `PUT /api/company/sequences/:id` | `InvoiceService`, `InvoiceFinalizationService`, `NumberingService`, `AdjustmentNoteService` | `invoices`, `invoice_items`, `invoice_snapshots`, `invoice_sequences`, `credit_debit_notes`, `credit_debit_note_items` |
| **§13** | Customer CRUD, GSTIN/PAN, Billing/Shipping, Search, Outstanding, CSV Import/Export, Autofill | Mod 7: Invoice, Customer & Product Mgmt | `/customers`, `/customers/:id` | `GET/POST/PUT /api/customers`, `POST /api/customers/import` | `CustomerService`, `CustomerCsvService` | `customers`, `invoices` |
| **§14** | Product/Service CRUD, SKU, HSN/SAC, Unit, Selling Price, Restricted Cost Price, GST Rate, CSV Import/Export | Mod 7: Invoice, Customer & Product Mgmt | `/products` | `GET/POST/PUT /api/products`, `POST /api/products/import` | `ProductService`, `ProductCsvService` | `products` |
| **§15** | Payment Tracking (Cash/UPI/Bank/Card/Cheque), Partial/Overpaid, Receipts, Reminders | Mod 8: Payment Tracking | `/payments`, Record Payment Drawer | `POST/GET /api/invoices/:id/payments`, `GET /api/payments`, `GET /api/payments/:paymentId/receipt`, `POST .../payment-reminder` | `PaymentService`, `ReceiptService` | `payments`, `invoices`, `files` |
| **§16** | Sales, GST, Payments, Outstanding, Overdue, Product/Customer Analytics, CSV/Excel/PDF Export | Mod 9: Reports & Analytics | `/reports` | `GET /api/reports/sales`, `/gst`, `/payments`, `/outstanding`, `/invoices` | `SalesReportService`, `GstReportService`, `OutstandingReportService`, `ExportService` | `invoices`, `invoice_items`, `payments`, `credit_debit_notes`, `customers`, `products` |
| **§18, §19, §25** | Notifications (In-App/Email/SMS/WhatsApp + Consent), Settings, Theme, Audit Logs, Security | Mod 10: Notifications, Settings, Audit & Security | Header Bell, `/settings/profile`, `/admin/settings`, `/admin/audit-logs` | `GET/PATCH /api/notifications`, `GET /api/audit-logs`, `PUT /api/company` | `NotificationDispatcher`, `AuditLogService`, `CompanyProfileService` | `notifications`, `audit_logs`, `company_settings`, `users` |
| **§21.1–§21.7** | Advanced: Smart Template Import, Recurring Invoices, Multi-Currency, 4 QR Types, Bulk Ops, Multi-Language, GST IRP Readiness | Cross-Module (Phase 7) | `/templates/builder/new` (Import), `/invoices/recurring`, `/reports` | `POST /api/templates/smart-import` (Phase 7), `/api/recurring-schedules`, `/api/bulk/*` | `SmartImportService`, `RecurringService`, `QrCodeService`, `ExportService` | `recurring_invoice_schedules`, `exchange_rates`, `files`, `background_jobs` |

---

## 2. Consistency & Gap Validation Summary

- **Single-Company Model Preserved**: Zero SaaS tenant IDs, subscription plans, or billing tables exist in schema or APIs.
- **No Arbitrary Code Execution**: `template_calculations` uses a deterministic lexer/AST + `decimal.js` evaluator.
- **Immutability & Concurrency Verified**: Finalized invoices freeze `invoice_snapshots` (protected by DB trigger) and acquire row locks on `invoice_sequences` (`FOR UPDATE`).
- **Dual Status Separation Verified**: `document_status` (`DRAFT`, `FINALIZED`, `ISSUED`, `CANCELLED`) and `payment_status` (`UNPAID`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `OVERPAID`) are independent columns.
- **Restricted Cost Price Protected**: `products.cost_price` is gated behind `products:read_cost`.

---

## 3. Explicit Assumptions & Unresolved Questions for Stakeholder Approval

### Assumptions Made
1. **Finalized vs. Issued Status Semantics**: `FINALIZED` represents internal calculation/snapshot lock (e.g., if an approval step is ever enabled or immediately prior to PDF dispatch), while `ISSUED` represents an invoice released to the customer. Both block silent edits to amounts/items.
2. **Default Queue Driver**: Redis + BullMQ is assumed for production deployments to manage Playwright Chromium concurrency cleanly, with a PostgreSQL `background_jobs` fallback for lightweight single-server installs.
3. **ORM / Query Layer**: Raw SQL migrations + typed query builder/ORM (e.g., Drizzle or Prisma or `pg` + Kysely) can be chosen in Prompt 2; the PostgreSQL schema in `DATABASE_ARCHITECTURE.md` is vendor-neutral DDL.

### Unresolved Questions (Please Confirm Before Prompt 2)
1. **Authentication & SSO**: Should **Google OAuth** be enabled in Phase 1 alongside email/password, or deferred until Phase 7/8?
2. **Email / SMS / WhatsApp Providers**: Which providers are preferred for transactional emails (e.g., AWS SES / SendGrid / SMTP) and optional WhatsApp/SMS alerts (e.g., Meta WhatsApp Cloud API / Twilio / Gupshup)?
3. **Cloud Storage Provider**: Should the initial deployment target **Amazon S3**, **Google Cloud Storage (GCS)**, or local MinIO/filesystem for dev with S3/GCS adapter in prod?
4. **Invoice State Transition (`FINALIZED` vs `ISSUED`)**: Should clicking "Generate / Finalize Invoice" transition directly to `ISSUED` (with `finalized_at` and `issued_at` stamped together), or do you want a two-step review where Employees mark `FINALIZED` and Accounts/Admin marks `ISSUED`?
5. **Overpayment & Credit Note Ledger Behavior**: When a payment exceeds `grand_total` (`OVERPAID`) or a Credit Note is issued, should excess credit remain strictly tied to that invoice or maintain a customer advance-credit balance?
6. **Smart Template Import (PRD §21.1)**: Should Smart Template Import in Phase 7 use deterministic PDF text/table extraction (e.g., `pdfjs-dist` + heuristics) or an external Vision/OCR/LLM service?
