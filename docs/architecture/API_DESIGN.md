# REST API Design & Contracts

**Base Path:** `/api` (Versioned internally or via `/api/v1` alias if needed for Android client)  
**Format:** `application/json` (except `multipart/form-data` uploads and binary PDF/CSV/Excel downloads)  
**Auth:** `Authorization: Bearer <accessToken>` + HttpOnly `refreshToken` cookie

---

## 1. Standard Conventions

### 1.1 Standard Response Envelope
```json
{
  "success": true,
  "data": {},
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 145,
    "requestId": "req_9f2a10c4"
  }
}
```
### 1.2 Standard Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid GSTIN checksum",
    "details": [{ "field": "dynamicFieldValues.customer_gstin", "message": "Invalid 15-character GSTIN" }],
    "requestId": "req_9f2a10c4"
  }
}
```

---

## 2. Authentication & Employees (PRD §24 + RBAC)

### 2.1 Authentication
| Method | Endpoint | Auth / Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public (Rate-limited) | Email & password login |
| `POST` | `/api/auth/google` | Public (Optional OAuth) | Exchange Google ID token for approved employee session |
| `POST` | `/api/auth/refresh` | Refresh Cookie | Rotate access & refresh tokens |
| `POST` | `/api/auth/logout` | Authenticated | Revoke current session |
| `POST` | `/api/auth/forgot-password` | Public (Rate-limited) | Send reset link to approved user email |
| `POST` | `/api/auth/reset-password` | Public (Token) | Reset password via hashed token |
| `GET` | `/api/auth/me` | Authenticated | Current user profile + effective permission list |

**Login Request / Response Example:**
```json
// POST /api/auth/login
{ "email": "ananya@acme.in", "password": "••••••••••••" }

// 200 OK
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOi...",
    "user": {
      "id": "u-01",
      "employeeId": "EMP-014",
      "name": "Ananya Rao",
      "roleCode": "ACCOUNTS_MANAGER",
      "permissions": ["invoices:read_all", "invoices:finalize", "payments:write", "reports:financial"]
    }
  }
}
```

### 2.2 Employees & Configurable Roles/Permissions
| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/employees` | `employees:read` | List/filter employees |
| `POST` | `/api/employees` | `employees:write` | Create/invite employee (self-reg disabled) |
| `PUT` | `/api/employees/:id` | `employees:write` | Update profile, role, status, or permission overrides |
| `DELETE` | `/api/employees/:id` | `employees:write` | Soft-deactivate/remove employee |
| `GET` | `/api/roles` | `roles:manage` | List roles & full permission matrix |
| `PUT` | `/api/roles/:id/permissions` | `roles:manage` | Configure role permissions dynamically |

---

## 3. Company Profile & Settings (PRD §24)

| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/company` | Authenticated | Get central company profile (autofill & display) |
| `PUT` | `/api/company` | `company:manage` | Update company details, GSTIN, bank/UPI, logo/signature refs |
| `GET` | `/api/company/sequences` | `settings:manage` | List invoice numbering sequences |
| `PUT` | `/api/company/sequences/:id` | `settings:manage` | Update prefix, suffix, FY format, digit count, reset rule |

---

## 4. Templates & Dynamic Forms (PRD §24)

### 4.1 Template Gallery, Builder & Versioning
| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/templates` | `templates:read_published` (Admin/TM also see `DRAFT`/`ARCHIVED`) | List templates with category/GST filters |
| `POST` | `/api/templates` | `templates:write` | Create new draft template |
| `GET` | `/api/templates/:id` | `templates:write` (or published read) | Full template builder definition |
| `PUT` | `/api/templates/:id` | `templates:write` | Save draft layout, sections, fields, calcs, mappings |
| `DELETE` | `/api/templates/:id` | `templates:archive` | Archive/soft-delete template |
| `POST` | `/api/templates/:id/duplicate` | `templates:write` | Clone template into new draft |
| `POST` | `/api/templates/:id/publish` | `templates:publish` | Validate required mappings & DAG, publish immutable version |
| `POST` | `/api/templates/:id/preview` | `templates:write` | Render sample PDF preview with mock/test data |
| `GET` | `/api/templates/:id/versions` | `templates:write` | List version history (`v1`, `v2`, ...) |
| `POST` | `/api/templates/:id/rollback` | `templates:publish` | Restore/promote an earlier version as new published version |
| `GET` | `/api/template-categories` | `templates:read_published` | List template categories |

### 4.2 Dynamic Form Engine
| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/templates/:id/form-schema` | `templates:read_published` | Compiled UI schema + company autofill defaults |
| `POST` | `/api/templates/:id/validate` | `invoices:write_draft` | Server-side validation of dynamic payload (`mode: 'DRAFT' | 'FINAL'`) |
| `POST` | `/api/templates/:id/calculate` | `invoices:write_draft` | Authoritative Decimal + GST + Safe AST calculation |

**Calculate Request / Response Example:**
```json
// POST /api/templates/7f3c9d10.../calculate
{
  "placeOfSupplyCode": "27",
  "currencyCode": "INR",
  "isReverseCharge": false,
  "dynamicFieldValues": { "shipping_charges": 0 },
  "items": [
    {
      "itemName": "Cloud Accounting License",
      "hsnSac": "998314",
      "quantity": 1,
      "unitPrice": 2000,
      "discountType": "FIXED",
      "discountValue": 200,
      "gstRate": 18,
      "isTaxInclusive": false
    }
  ]
}

// 200 OK (Matches PRD §10.3 example)
{
  "success": true,
  "data": {
    "taxMode": "INTER_STATE_IGST",
    "subtotalAmount": "2000.00",
    "discountAmount": "200.00",
    "taxableAmount": "1800.00",
    "cgstAmount": "0.00",
    "sgstAmount": "0.00",
    "igstAmount": "324.00",
    "utgstAmount": "0.00",
    "totalTaxAmount": "324.00",
    "roundingAdjustment": "0.00",
    "grandTotal": "2124.00",
    "amountInWords": "Rupees Two Thousand One Hundred Twenty-Four Only"
  }
}
```

---

## 5. Invoices, Snapshots & Credit/Debit Notes (PRD §24)

| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/invoices` | `invoices:read_all` or `invoices:read_own` | Paginated, filtered invoice listing |
| `POST` | `/api/invoices` | `invoices:write_draft` | Create draft invoice |
| `GET` | `/api/invoices/:id` | `invoices:read_*` (ownership checked) | Full invoice + snapshot + items |
| `PUT` | `/api/invoices/:id` | `invoices:write_draft` | Update draft only (**409 Conflict** if already `ISSUED`) |
| `POST` | `/api/invoices/:id/finalize` | `invoices:finalize` | Strict validate, atomic numbering, freeze snapshot, enqueue PDF |
| `POST` | `/api/invoices/:id/cancel` | `invoices:cancel` | Void/cancel issued invoice with mandatory reason |
| `POST` | `/api/invoices/:id/duplicate` | `invoices:write_draft` | Clone into a new `DRAFT` |
| `GET` | `/api/invoices/:id/pdf` | `invoices:pdf` | Return short-lived signed URL (or trigger regenerate if missing) |
| `POST` | `/api/invoices/:id/share` | `invoices:pdf` | Send invoice PDF via Email / generate WhatsApp share payload |
| `POST` | `/api/invoices/:id/credit-notes` | `notes:write` | Issue Credit Note against issued invoice |
| `POST` | `/api/invoices/:id/debit-notes` | `notes:write` | Issue Debit Note against issued invoice |

---

## 6. Customers & Products (PRD §24)

| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/customers` | `customers:read` | Search/filter customers + outstanding summary |
| `POST` | `/api/customers` | `customers:write` | Create customer |
| `PUT` | `/api/customers/:id` | `customers:write` | Update or archive customer |
| `POST` | `/api/customers/import` | `customers:write` | CSV import with row-level validation report |
| `GET` | `/api/products` | `products:read` | Search products (`cost_price` omitted unless `products:read_cost`) |
| `POST` | `/api/products` | `products:write` | Create product/service |
| `PUT` | `/api/products/:id` | `products:write` | Update/deactivate product |
| `POST` | `/api/products/import` | `products:write` | CSV import |

---

## 7. Payments & Receipts (PRD §24)

| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/invoices/:id/payments` | `payments:write` | Record manual/partial payment, update status, enqueue receipt PDF |
| `GET` | `/api/invoices/:id/payments` | `payments:read` | Payment history for an invoice |
| `GET` | `/api/payments` | `payments:read` | Global payment dashboard listing |
| `GET` | `/api/payments/:paymentId/receipt` | `payments:read` | Short-lived signed URL for payment receipt PDF |
| `POST` | `/api/invoices/:id/payment-reminder` | `payments:write` | Send payment reminder via configured channel |

---

## 8. Reports, Notifications, Files & Audit Logs (PRD §24)

| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/reports/sales` | `reports:financial` | Sales & monthly/yearly revenue (`?format=json\|csv\|xlsx\|pdf`) |
| `GET` | `/api/reports/gst` | `reports:financial` | GST summary & taxable value breakdown (operational summary) |
| `GET` | `/api/reports/payments` | `reports:financial` | Payment collection report by method & date |
| `GET` | `/api/reports/outstanding` | `reports:financial` | Customer-wise & aging outstanding/overdue report |
| `GET` | `/api/reports/invoices` | `reports:financial` | Detailed invoice register & employee activity |
| `GET` | `/api/notifications` | Authenticated | User's in-app notifications |
| `PATCH` | `/api/notifications/:id/read` | Authenticated | Mark notification read |
| `POST` | `/api/files/upload` | Authenticated (purpose-checked) | Validate MIME/size & upload private asset |
| `GET` | `/api/audit-logs` | `audit:read` | Query immutable audit trail (filter by actor, action, entity, date) |
