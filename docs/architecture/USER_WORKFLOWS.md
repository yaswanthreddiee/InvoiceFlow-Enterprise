# Business Workflows & Sequence Diagrams

This document defines the end-to-end execution sequences for all 11 core business workflows derived from PRD v1.1.  
*(Summary sequence diagram file: [USER_WORKFLOWS.mmd](file:///c:/Users/DELL/Downloads/invoiceApp/docs/diagrams/USER_WORKFLOWS.mmd))*

---

## 1. Employee Login (Email/Password & Optional Google OAuth)

```mermaid
sequenceDiagram
    autonumber
    actor Emp as Employee / User
    participant UI as Login Page (React)
    participant API as AuthController + RateLimiter
    participant AuthSvc as AuthService
    participant DB as PostgreSQL (users, user_sessions, audit_logs)

    Emp->>UI: Enter email & password (or click Sign in with Google)
    UI->>API: POST /api/auth/login { email, password }
    API->>API: Check IP/account rate limit & validate payload (Zod)
    API->>AuthSvc: authenticate(email, password)
    AuthSvc->>DB: SELECT user + role + effective permissions WHERE email=? AND deleted_at IS NULL
    alt User not found, INACTIVE, or email unverified
        AuthSvc-->>API: 401/403 AuthError (generic message for invalid creds)
        API->>DB: INSERT audit_logs (LOGIN_FAILED)
        API-->>UI: Show error banner
    else Valid credentials & ACTIVE status
        AuthSvc->>AuthSvc: Verify Argon2id/Bcrypt password hash
        AuthSvc->>DB: INSERT user_sessions (hashed refresh token, IP, UA, expiry)
        AuthSvc->>DB: UPDATE users SET last_login_at = NOW()
        AuthSvc->>DB: INSERT audit_logs (LOGIN_SUCCESS)
        AuthSvc-->>API: Access JWT (15m) + HttpOnly Refresh Cookie (7d) + UserProfile + Permissions
        API-->>UI: 200 OK
        UI->>UI: Store permissions in AuthContext & redirect to Role Dashboard
    end
```

---

## 2. Template Creation (No-Code Builder)

```mermaid
sequenceDiagram
    autonumber
    actor TM as Template Manager / Admin
    participant Builder as Template Builder UI
    participant API as TemplateController + RBAC
    participant TmplSvc as TemplateService
    participant CalcParser as Safe AST Validator
    participant Store as Private GCS/S3
    participant DB as PostgreSQL

    TM->>Builder: Enter name, category, paper size (A4/A5/Letter/Custom)
    Builder->>API: POST /api/templates { name, categoryId, paperSize, supportsGst }
    API->>TM: Verify permission `templates:write`
    API->>TmplSvc: createTemplateWithInitialDraft()
    TmplSvc->>DB: INSERT templates (status=DRAFT) + template_versions (v1, status=DRAFT)
    TmplSvc-->>Builder: Return templateId & versionId

    opt Upload existing invoice design asset
        TM->>Builder: Upload background/logo PNG/PDF
        Builder->>API: POST /api/files/upload (multipart)
        API->>Store: Store in private bucket
        API->>DB: INSERT files metadata
    end

    TM->>Builder: Configure sections, 10 field types, validation, conditional rules, repeater & mappings
    TM->>Builder: Configure calculation formulas
    Builder->>API: PUT /api/templates/:id (sections, fields, calculations, mappings, layoutConfig)
    API->>CalcParser: Parse expressionAst & check DAG (no cycles, no JS eval)
    CalcParser-->>API: Valid AST
    API->>DB: Transactional upsert of version child tables + audit_logs
    API-->>Builder: 200 OK (Draft saved)
```

---

## 3. Template Publishing (Validation Gate & Immutability)

```mermaid
sequenceDiagram
    autonumber
    actor TM as Template Manager / Admin
    participant Builder as Template Builder UI
    participant API as TemplateController
    participant TmplSvc as TemplatePublishService
    participant DB as PostgreSQL
    participant Notif as NotificationService

    TM->>Builder: Click "Publish Template"
    Builder->>API: POST /api/templates/:id/publish
    API->>API: Verify `templates:publish` permission
    API->>TmplSvc: validateAndPublish(templateId)
    TmplSvc->>DB: Load draft template_version + sections + fields + calcs + mappings
    TmplSvc->>TmplSvc: Check required PDF mappings (company_name, customer_name, invoice_number, invoice_date, grand_total)
    TmplSvc->>TmplSvc: Verify calculation DAG & GST rules
    alt Validation fails
        TmplSvc-->>API: 422 Unprocessable Entity (list of missing mappings/errors)
        API-->>Builder: Highlight invalid fields/mappings in Builder
    else Validation succeeds
        TmplSvc->>DB: BEGIN TX
        TmplSvc->>DB: UPDATE template_versions SET status='PUBLISHED', published_by=?, published_at=NOW()
        TmplSvc->>DB: UPDATE templates SET status='PUBLISHED', active_version_id=versionId
        TmplSvc->>DB: INSERT audit_logs (TEMPLATE_PUBLISHED)
        TmplSvc->>DB: COMMIT
        TmplSvc->>Notif: Emit `TEMPLATE_PUBLISHED` in-app notification
        API-->>Builder: 200 OK (Now visible in Employee Gallery)
    end
```

---

## 4. Dynamic Form Generation (With Autofill & Conditional Rules)

```mermaid
sequenceDiagram
    autonumber
    actor Emp as Employee / Operator
    participant UI as Dynamic Form Engine (React)
    participant API as DynamicFormController
    participant FormSvc as DynamicFormService
    participant DB as PostgreSQL / Redis Cache

    Emp->>UI: Click "Use Template" on published template card
    UI->>API: GET /api/templates/:id/form-schema
    API->>API: Verify `templates:read_published` & role visibility
    API->>FormSvc: buildFormSchema(templateId, userId)
    FormSvc->>DB: Fetch active PUBLISHED template_version + sections + fields + calcs
    FormSvc->>DB: Fetch company_settings (autofill) + next sequence preview
    FormSvc-->>API: Compiled FormSchema JSON
    API-->>UI: 200 OK (< 2s NFR target)
    UI->>UI: Render dynamic sections, attach Zod validators & visibility predicates

    Emp->>UI: Search & select saved Customer
    UI->>API: GET /api/customers/:customerId
    API-->>UI: Customer details (GSTIN, billing/shipping addresses, state)
    UI->>UI: Autofill customer fields & re-evaluate conditional visibility (e.g., show GSTIN, switch IGST vs CGST/SGST)
```

---

## 5. Invoice Creation (Save Draft & Resume)

```mermaid
sequenceDiagram
    autonumber
    actor Emp as Employee / Operator
    participant UI as Dynamic Invoice Form
    participant API as InvoiceController
    participant InvSvc as InvoiceService
    participant DB as PostgreSQL

    Emp->>UI: Fill partial invoice details and click "Save Draft"
    UI->>API: POST /api/invoices { templateId, customerId, dynamicFieldValues, items, status: "DRAFT" }
    API->>API: Verify `invoices:write_draft`
    API->>InvSvc: saveDraft(payload, actorId)
    InvSvc->>InvSvc: Validate structural data types (allow missing required fields for Draft)
    InvSvc->>InvSvc: Run Calculation Engine for current draft totals
    InvSvc->>DB: BEGIN TX
    InvSvc->>DB: INSERT invoices (document_status='DRAFT', invoice_number=NULL or temp draft ref)
    InvSvc->>DB: INSERT invoice_items
    InvSvc->>DB: INSERT audit_logs (INVOICE_DRAFT_CREATED)
    InvSvc->>DB: COMMIT
    InvSvc-->>API: 201 Created (draft invoice ID)
    API-->>UI: Toast "Draft saved"

    Note over Emp,UI: Later, employee resumes draft from Invoice List
    Emp->>UI: Open draft invoice
    UI->>API: GET /api/invoices/:id
    API-->>UI: Draft payload + pinned templateVersionId
    UI->>API: PUT /api/invoices/:id (updated draft values)
```

---

## 6. GST Calculation Workflow (Authoritative Decimal Engine)

```mermaid
sequenceDiagram
    autonumber
    actor Emp as Employee / Operator
    participant UI as Dynamic Invoice Form
    participant API as DynamicFormController
    participant Calc as CalculationAndGstService
    participant SafeAST as SafeExpressionEvaluator

    Emp->>UI: Add/edit product rows, discount, shipping, or Place of Supply
    UI->>API: POST /api/templates/:id/calculate { placeOfSupplyCode, currencyCode, isReverseCharge, items, dynamicFieldValues }
    API->>Calc: calculateInvoice(templateVersionId, input)
    Calc->>Calc: Convert all numbers to Decimal(value) (zero float arithmetic)
    loop For each line item
        Calc->>Calc: Compute gross = qty * unitPrice
        Calc->>Calc: Apply item discount (FIXED or PERCENT)
        alt Price is Tax-Inclusive
            Calc->>Calc: taxable = lineAmount / (1 + gstRate / 100)
        else Price is Tax-Exclusive
            Calc->>Calc: taxable = gross - itemDiscount
        end
        alt Exempt / Nil-rated / Non-GST OR Foreign Currency without explicit domestic GST
            Calc->>Calc: tax = 0
        else Company State == Place of Supply (Intra-state)
            Calc->>Calc: CGST = tax/2, SGST (or UTGST if UT) = tax/2
        else Company State != Place of Supply (Inter-state)
            Calc->>Calc: IGST = tax
        end
    end
    Calc->>SafeAST: Evaluate template_calculations in topological execution_order
    SafeAST-->>Calc: Custom calculated outputs (charges, grand total)
    Calc->>Calc: Apply configured rounding rule + generate Indian numbering Amount in Words
    Calc-->>API: Full CalculationBreakdown JSON
    API-->>UI: 200 OK (near-instantaneous) -> Update totals & tax table
```

---

## 7. Invoice Finalization (Concurrency-Safe Numbering & Snapshot)

```mermaid
sequenceDiagram
    autonumber
    actor Emp as Employee / Operator
    participant UI as Dynamic Form / Preview
    participant API as InvoiceController
    participant InvSvc as InvoiceFinalizationService
    participant Calc as CalculationAndGstService
    participant DB as PostgreSQL
    participant Queue as Job Queue

    Emp->>UI: Click "Finalize & Issue"
    UI->>API: POST /api/invoices/:id/finalize
    API->>API: Verify `invoices:finalize`
    API->>InvSvc: finalizeInvoice(invoiceId, actorId)
    InvSvc->>DB: Load draft + template_version + company_settings + customer + items
    InvSvc->>InvSvc: Enforce strict validation (all required & conditional fields, GSTIN checksum)
    InvSvc->>Calc: Recompute authoritative totals & breakdown on backend

    InvSvc->>DB: BEGIN TRANSACTION
    InvSvc->>DB: SELECT * FROM invoice_sequences WHERE sequence_key=? FOR UPDATE
    Note right of DB: Row lock guarantees zero duplicate numbers under concurrency
    DB-->>InvSvc: Locked sequence (e.g. next_number = 42)
    InvSvc->>InvSvc: Format "INV/2026-27/0042" & increment next_number = 43
    InvSvc->>DB: UPDATE invoice_sequences SET next_number = 43
    InvSvc->>DB: UPDATE invoices SET invoice_number=?, document_status='ISSUED', payment_status='UNPAID', finalized_at=NOW(), issued_at=NOW(), outstanding_amount=grand_total
    InvSvc->>DB: INSERT invoice_snapshots (company_snapshot, customer_snapshot, template_version_snapshot, calculation_breakdown, rendered_payload, amount_in_words)
    InvSvc->>DB: INSERT audit_logs (INVOICE_FINALIZED)
    InvSvc->>DB: COMMIT

    InvSvc->>Queue: Enqueue `GENERATE_INVOICE_PDF` job { invoiceId }
    InvSvc-->>API: 200 OK { invoiceNumber, documentStatus: "ISSUED", pdfJobStatus: "QUEUED" }
    API-->>UI: Redirect to Invoice Preview & poll/subscribe for PDF ready
```

---

## 8. PDF Generation & Secure Delivery

```mermaid
sequenceDiagram
    autonumber
    participant Queue as Job Queue (BullMQ / Outbox)
    participant Worker as PDF Worker
    participant Compiler as HtmlTemplateCompiler
    participant Browser as Playwright Chromium
    participant DB as PostgreSQL
    participant Store as Private GCS / S3
    actor Emp as Employee / User

    Queue->>Worker: Dequeue GENERATE_INVOICE_PDF { invoiceId }
    Worker->>DB: Load invoice + invoice_snapshots (never live mutable company/product tables!)
    Worker->>Compiler: Compile HTML/CSS using template_version_snapshot + template_mappings + QR SVGs (UPI/Invoice)
    Compiler-->>Worker: Self-contained HTML with embedded Unicode fonts & @page rules
    Worker->>Browser: page.setContent(html) -> page.pdf({ format, printBackground: true })
    Browser-->>Worker: PDF Buffer (< 5s target)
    Worker->>Store: PutObject private key `invoices/2026/04/INV-2026-27-0042-v1.pdf`
    Worker->>DB: INSERT files (entity_type='INVOICE', checksum, size, version_number)
    Worker->>DB: UPDATE invoices SET latest_pdf_file_id = file.id
    Worker->>DB: INSERT audit_logs (PDF_GENERATED)

    Emp->>API: GET /api/invoices/:id/pdf
    API->>API: Verify `invoices:pdf` & invoice read scope
    API->>Store: Generate short-lived Signed URL (e.g. 5 min TTL, Content-Disposition)
    API-->>Emp: 200 OK { signedUrl } (or authenticated stream)
    Emp->>Store: Download / Print PDF
```

---

## 9. Payment Recording (Partial, Full & Overpaid Tracking)

```mermaid
sequenceDiagram
    autonumber
    actor AM as Accounts Manager
    participant UI as Payment Modal / Dashboard
    participant API as PaymentController
    participant PaySvc as PaymentService
    participant DB as PostgreSQL
    participant Queue as Job Queue

    AM->>UI: Open invoice & enter payment (amount, date, method=UPI/Bank/Cash, reference)
    UI->>API: POST /api/invoices/:id/payments
    API->>API: Verify `payments:write`
    API->>PaySvc: recordPayment(invoiceId, dto, actorId)
    PaySvc->>DB: BEGIN TRANSACTION
    PaySvc->>DB: SELECT * FROM invoices WHERE id=? FOR UPDATE
    PaySvc->>PaySvc: Validate invoice is ISSUED (not DRAFT or CANCELLED)
    PaySvc->>DB: INSERT payments (payment_number, amount, method, reference)
    PaySvc->>PaySvc: newPaid = paid_amount + amount; newOutstanding = max(0, grand_total - newPaid)
    PaySvc->>PaySvc: Determine status: PARTIALLY_PAID / PAID / OVERPAID
    PaySvc->>DB: UPDATE invoices SET paid_amount=?, outstanding_amount=?, payment_status=?
    PaySvc->>DB: INSERT audit_logs (PAYMENT_RECORDED)
    PaySvc->>DB: COMMIT
    PaySvc->>Queue: Enqueue GENERATE_PAYMENT_RECEIPT_PDF & PAYMENT_RECEIVED notification
    PaySvc-->>API: 201 Created { payment, updatedInvoiceSummary }
    API-->>UI: Update Payment Dashboard & show Receipt download action
```

---

## 10. Payment Receipt Generation

```mermaid
sequenceDiagram
    autonumber
    participant Queue as Job Queue
    participant Worker as PDF Worker
    participant DB as PostgreSQL
    participant Store as Private GCS / S3
    actor AM as Accounts Manager

    Queue->>Worker: Dequeue GENERATE_PAYMENT_RECEIPT_PDF { paymentId }
    Worker->>DB: Load payment + invoice + invoice_snapshots (company/customer) + default receipt template
    Worker->>Worker: Render Payment Receipt HTML/CSS (payment_number, invoice_number, amount, mode, ref, balance remaining)
    Worker->>Worker: Playwright page.pdf() -> Receipt PDF Buffer
    Worker->>Store: Upload private file `receipts/{paymentId}.pdf`
    Worker->>DB: INSERT files & UPDATE payments SET receipt_file_id = file.id
    AM->>API: GET /api/payments/:paymentId/receipt
    API->>API: Verify `payments:read`
    API->>Store: Return signed URL
    Store-->>AM: Download / Email Payment Receipt PDF
```

---

## 11. Reporting & Analytics Export

```mermaid
sequenceDiagram
    autonumber
    actor User as Accounts Mgr / Company Admin
    participant UI as Reports & Analytics UI
    participant API as ReportsController
    participant RepSvc as ReportingService
    participant DB as PostgreSQL (Read Queries)

    User->>UI: Open Reports -> Select "GST Summary" + Date Range + Format (View / CSV / Excel / PDF)
    UI->>API: GET /api/reports/gst?from=2026-04-01&to=2026-06-30&export=xlsx
    API->>API: Verify `reports:financial` & `reports:export`
    API->>RepSvc: generateGstSummary(filters, userScope)
    RepSvc->>DB: Aggregate issued invoices (exclude DRAFT/CANCELLED) + credit/debit note adjustments
    DB-->>RepSvc: Taxable values, CGST, SGST, IGST, UTGST by HSN & rate slab
    alt View in UI
        RepSvc-->>API: JSON summary + disclaimer ("Operational summary, not official GST return")
        API-->>UI: Render charts & tables
    else Export (CSV / Excel / PDF)
        RepSvc->>RepSvc: Format stream using ExcelJS / CSV / Playwright PDF
        RepSvc->>DB: INSERT audit_logs (REPORT_EXPORTED)
        API-->>User: Stream file download with Content-Disposition attachment
    end
```
