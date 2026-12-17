# Database Architecture — PostgreSQL Schema Design

**Database Engine:** PostgreSQL 16+  
**Primary Key Strategy:** `UUID` (`DEFAULT gen_random_uuid()`) across all tables (PRD §23)  
**Financial Precision:** Fixed-point `NUMERIC(18,4)` / `NUMERIC(18,2)` — zero floating-point columns (`REAL`/`DOUBLE PRECISION`)  
**Scope:** Single-company internal architecture — zero SaaS tenant or subscription billing tables (PRD §23 & §30)

*(Canonical ER diagram file: [DATABASE_ER_DIAGRAM.mmd](file:///c:/Users/DELL/Downloads/invoiceApp/docs/diagrams/DATABASE_ER_DIAGRAM.mmd))*

---

## 1. PRD Mandatory Entities vs. Proposed Implementation Entities

| Category | Tables | Source |
|---|---|---|
| **Mandatory PRD §23 Entities** | `users`, `roles`, `permissions`, `company_settings`, `templates`, `template_versions`, `template_sections`, `template_fields`, `template_calculations`, `template_mappings`, `customers`, `products`, `invoices`, `invoice_items`, `invoice_snapshots`, `invoice_sequences`, `payments`, `credit_debit_notes` (fulfills `credit_notes / debit_notes`), `files`, `notifications`, `audit_logs` | Explicit in PRD §23 |
| **Proposed Normalization & Feature Entities** | `role_permissions`, `user_permissions`, `user_sessions`, `password_reset_tokens`, `template_categories`, `branches`, `credit_debit_note_items`, `recurring_invoice_schedules`, `exchange_rates`, `background_jobs` | Required to normalize M:N relationships, sessions/reset tokens (PRD §4.1), categories (§7.1), optional branches (§5), credit/debit line breakdown (§12.4), recurring (§21.2), multi-currency (§21.3), and Redis-optional job queue (§26.2) |

---

## 2. Entity Relationship Overview

```mermaid
erDiagram
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : mapped
    roles ||--o{ users : assigned
    users ||--o{ user_permissions : overrides
    template_categories ||--o{ templates : categorizes
    templates ||--o{ template_versions : versions
    template_versions ||--o{ template_sections : sections
    template_versions ||--o{ template_fields : fields
    template_versions ||--o{ template_calculations : calculations
    template_versions ||--o{ template_mappings : mappings
    customers ||--o{ invoices : billed_to
    users ||--o{ invoices : created_by
    template_versions ||--o{ invoices : rendered_from
    invoice_sequences ||--o{ invoices : numbers
    invoices ||--o{ invoice_items : line_items
    products ||--o{ invoice_items : references
    invoices ||--|| invoice_snapshots : freezes
    invoices ||--o{ payments : collects
    invoices ||--o{ credit_debit_notes : adjusts
    credit_debit_notes ||--o{ credit_debit_note_items : lines
```

---

## 3. Detailed Table Specifications

### 3.1 Identity, Roles & Sessions (Module 1)

#### `roles` *(Mandatory PRD)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `code` | `VARCHAR(50)` | `UNIQUE NOT NULL` | `COMPANY_ADMIN`, `TEMPLATE_MANAGER`, `ACCOUNTS_MANAGER`, `EMPLOYEE`, or custom |
| `name` | `VARCHAR(100)` | `NOT NULL` | Display name |
| `description` | `TEXT` | | |
| `is_system` | `BOOLEAN` | `NOT NULL DEFAULT false` | Prevents deleting core 4 roles |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

#### `permissions` *(Mandatory PRD)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `code` | `VARCHAR(80)` | `UNIQUE NOT NULL` | e.g., `templates:publish`, `products:read_cost` |
| `module` | `VARCHAR(50)` | `NOT NULL` | Grouping key for admin UI matrix |
| `action` | `VARCHAR(50)` | `NOT NULL` | `read`, `write`, `publish`, `finalize`, etc. |
| `description` | `TEXT` | | |

#### `role_permissions` *(Proposed Normalization)*
- `id UUID PK`, `role_id UUID FK -> roles(id) ON DELETE CASCADE`, `permission_id UUID FK -> permissions(id) ON DELETE CASCADE`, `allowed BOOLEAN NOT NULL DEFAULT true`.
- Unique Constraint: `UQ (role_id, permission_id)`.

#### `user_permissions` *(Proposed Per-User Override)*
- `id UUID PK`, `user_id UUID FK -> users(id) ON DELETE CASCADE`, `permission_id UUID FK -> permissions(id) ON DELETE CASCADE`, `allowed BOOLEAN NOT NULL`.
- Unique Constraint: `UQ (user_id, permission_id)`.

#### `users` *(Mandatory PRD)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `employee_id` | `VARCHAR(50)` | `UNIQUE NOT NULL` | Company employee code (PRD §4.2) |
| `name` | `VARCHAR(150)` | `NOT NULL` | |
| `email` | `VARCHAR(255)` | `UNIQUE NOT NULL` | Lowercased via check/trigger |
| `mobile_number` | `VARCHAR(20)` | | |
| `password_hash` | `VARCHAR(255)` | `NULLABLE` | Argon2id hash (nullable if Google-only) |
| `google_id` | `VARCHAR(255)` | `UNIQUE NULLABLE` | Optional Google OAuth (PRD §4.1) |
| `department` | `VARCHAR(100)` | | |
| `designation` | `VARCHAR(100)` | | |
| `role_id` | `UUID` | `FK -> roles(id) NOT NULL` | |
| `status` | `VARCHAR(20)` | `NOT NULL CHECK (status IN ('INVITED','ACTIVE','INACTIVE'))` | |
| `email_verified` | `BOOLEAN` | `NOT NULL DEFAULT false` | |
| `preferences` | `JSONB` | `NOT NULL DEFAULT '{}'` | Theme, accent, language, timezone, notification prefs (PRD §19.3) |
| `last_login_at` | `TIMESTAMPTZ` | | |
| `deleted_at` | `TIMESTAMPTZ` | | Soft delete (PRD §23) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

- Indexes: `idx_users_role_status (role_id, status) WHERE deleted_at IS NULL`.

#### `user_sessions` & `password_reset_tokens` *(Proposed Auth Tables)*
- `user_sessions`: `id UUID PK`, `user_id UUID FK -> users(id)`, `token_hash VARCHAR(128) UNIQUE NOT NULL`, `ip_address INET`, `user_agent TEXT`, `expires_at TIMESTAMPTZ NOT NULL`, `revoked_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- `password_reset_tokens`: `id UUID PK`, `user_id UUID FK -> users(id)`, `token_hash VARCHAR(128) UNIQUE NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `used_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.

---

### 3.2 Company Profile & Branches (Module 2)

#### `company_settings` *(Mandatory PRD)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | Single-row enforced via `singleton_lock BOOLEAN UNIQUE DEFAULT true CHECK (singleton_lock = true)` |
| `company_name` | `VARCHAR(200)` | `NOT NULL` | |
| `registered_name` | `VARCHAR(200)` | `NOT NULL` | |
| `gstin` | `VARCHAR(15)` | | 15-char Indian GSTIN |
| `pan` | `VARCHAR(10)` | | 10-char PAN |
| `address` | `TEXT` | `NOT NULL` | |
| `state_code` | `VARCHAR(5)` | `NOT NULL` | Indian GST State Code (e.g., `29`, `27`, `36`) |
| `state_name` | `VARCHAR(100)` | `NOT NULL` | |
| `pin_code` | `VARCHAR(10)` | `NOT NULL` | |
| `phone` | `VARCHAR(30)` | | |
| `email` | `VARCHAR(255)` | | |
| `website` | `VARCHAR(255)` | | |
| `bank_details` | `JSONB` | `NOT NULL DEFAULT '{}'` | `{ bankName, accountName, accountNumberEncrypted, ifsc, branch }` |
| `upi_id` | `VARCHAR(100)` | | |
| `signatory_name` | `VARCHAR(150)` | | |
| `logo_file_id` | `UUID` | `FK -> files(id)` | |
| `signature_file_id` | `UUID` | `FK -> files(id)` | |
| `invoice_defaults` | `JSONB` | `NOT NULL DEFAULT '{}'` | Default template, payment terms, footer, rounding, amount-in-words format |
| `tax_defaults` | `JSONB` | `NOT NULL DEFAULT '{}'` | Default GST rates, UT state codes, reverse charge rules |
| `updated_by` | `UUID` | `FK -> users(id)` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

#### `branches` *(Proposed Optional Extension per PRD §5 & §12.5)*
- `id UUID PK`, `company_id UUID FK -> company_settings(id)`, `code VARCHAR(30) UNIQUE NOT NULL`, `name VARCHAR(150) NOT NULL`, `gstin VARCHAR(15)`, `address TEXT`, `state_code VARCHAR(5) NOT NULL`, `pin_code VARCHAR(10)`, `is_active BOOLEAN NOT NULL DEFAULT true`.

---

### 3.3 Dynamic Templates Engine (Modules 3 & 4)

#### `template_categories` *(Proposed per PRD §7.1 & §20)*
- `id UUID PK`, `code VARCHAR(50) UNIQUE NOT NULL`, `name VARCHAR(100) NOT NULL`, `description TEXT`, `is_system BOOLEAN NOT NULL DEFAULT false`.
- Seeded with the 11 PRD categories (`GST Tax Invoice`, `Sales Invoice`, `Service Invoice`, `Proforma Invoice`, `Purchase Invoice`, `Estimate / Quotation`, `Payment Receipt`, `Credit Note`, `Debit Note`, `Delivery Challan`, `General Invoice`).

#### `templates` *(Mandatory PRD)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `code` | `VARCHAR(80)` | `UNIQUE NOT NULL` | |
| `name` | `VARCHAR(150)` | `NOT NULL` | |
| `description` | `TEXT` | | |
| `category_id` | `UUID` | `FK -> template_categories(id) NOT NULL` | |
| `active_version_id` | `UUID` | `NULLABLE` | Points to current `PUBLISHED` `template_versions.id` |
| `status` | `VARCHAR(20)` | `NOT NULL CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED'))` | |
| `supports_gst` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `paper_size` | `VARCHAR(20)` | `NOT NULL DEFAULT 'A4'` | `A4`, `A5`, `LETTER`, `CUSTOM` |
| `allowed_role_ids` | `JSONB` | `NOT NULL DEFAULT '[]'` | Optional role restriction; empty = all permitted roles |
| `created_by` | `UUID` | `FK -> users(id) NOT NULL` | |
| `deleted_at` | `TIMESTAMPTZ` | | Soft delete |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

#### `template_versions` *(Mandatory PRD)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `template_id` | `UUID` | `FK -> templates(id) ON DELETE CASCADE NOT NULL` | |
| `version_number` | `INTEGER` | `NOT NULL` | `UQ (template_id, version_number)` |
| `status` | `VARCHAR(20)` | `NOT NULL CHECK (status IN ('DRAFT','PUBLISHED','SUPERSEDED','ARCHIVED'))` | Published rows are immutable |
| `layout_config` | `JSONB` | `NOT NULL` | Paper dimensions, margins, pages, header/footer, elements tree |
| `theme_config` | `JSONB` | `NOT NULL DEFAULT '{}'` | Fonts, colors, borders |
| `numbering_override` | `JSONB` | | Optional sequence override |
| `source_design_file_id` | `UUID` | `FK -> files(id)` | Uploaded design / Smart Import source |
| `created_by` | `UUID` | `FK -> users(id) NOT NULL` | |
| `published_by` | `UUID` | `FK -> users(id)` | |
| `published_at` | `TIMESTAMPTZ` | | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

#### `template_sections` *(Mandatory PRD)*
- `id UUID PK`, `template_version_id UUID FK -> template_versions(id) ON DELETE CASCADE`, `section_key VARCHAR(80) NOT NULL`, `title VARCHAR(150) NOT NULL`, `section_type VARCHAR(20) NOT NULL CHECK (section_type IN ('STANDARD','REPEATER'))`, `display_order INTEGER NOT NULL`, `is_collapsible BOOLEAN NOT NULL DEFAULT false`, `visibility_rule JSONB`.
- Unique: `UQ (template_version_id, section_key)`.

#### `template_fields` *(Mandatory PRD)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `template_version_id` | `UUID` | `FK -> template_versions(id) ON DELETE CASCADE NOT NULL` | |
| `section_id` | `UUID` | `FK -> template_sections(id) ON DELETE CASCADE NOT NULL` | |
| `field_key` | `VARCHAR(80)` | `NOT NULL` | `UQ (template_version_id, field_key)` |
| `label` | `VARCHAR(150)` | `NOT NULL` | |
| `field_type` | `VARCHAR(30)` | `NOT NULL` | `text`, `textarea`, `number`, `email`, `phone`, `address`, `date`, `dropdown`, `radio`, `checkbox`, `gstin`, `pan`, `repeater`, `file`, `image`, `calculated`, `hidden` |
| `placeholder` | `VARCHAR(255)` | | |
| `description` | `TEXT` | | |
| `is_required` | `BOOLEAN` | `NOT NULL DEFAULT false` | |
| `is_readonly` | `BOOLEAN` | `NOT NULL DEFAULT false` | |
| `include_in_pdf` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `include_in_calc` | `BOOLEAN` | `NOT NULL DEFAULT false` | |
| `display_order` | `INTEGER` | `NOT NULL` | |
| `default_value` | `JSONB` | | |
| `options_config` | `JSONB` | | Static options or autofill source key |
| `validation_rules` | `JSONB` | | min, max, minLength, maxLength, pattern, checksum |
| `visibility_rule` | `JSONB` | | Conditional predicate AST |
| `repeater_columns` | `JSONB` | | Column definitions when `field_type = 'repeater'` |

#### `template_calculations` *(Mandatory PRD)*
- `id UUID PK`, `template_version_id UUID FK -> template_versions(id) ON DELETE CASCADE`, `calc_key VARCHAR(80) NOT NULL`, `formula_name VARCHAR(150) NOT NULL`, `formula_type VARCHAR(30) NOT NULL CHECK (formula_type IN ('ARITHMETIC','SUM_REPEATER','GST_ENGINE','CONDITIONAL'))`, `output_field_key VARCHAR(80) NOT NULL`, `input_field_keys JSONB NOT NULL`, `expression_ast TEXT NOT NULL`, `execution_order INTEGER NOT NULL`, `decimal_precision INTEGER NOT NULL DEFAULT 2`, `rounding_mode VARCHAR(20) NOT NULL DEFAULT 'HALF_UP'`, `condition_rule JSONB`, `tax_treatment VARCHAR(30)`, `is_visible BOOLEAN NOT NULL DEFAULT true`.
- Unique: `UQ (template_version_id, calc_key)`.

#### `template_mappings` *(Mandatory PRD)*
- `id UUID PK`, `template_version_id UUID FK -> template_versions(id) ON DELETE CASCADE`, `field_id UUID FK -> template_fields(id) NULLABLE`, `source_key VARCHAR(120) NOT NULL`, `pdf_element_id VARCHAR(100) NOT NULL`, `page_number INTEGER NOT NULL DEFAULT 1`, `position_coords JSONB`, `style_overrides JSONB`, `format_pattern VARCHAR(60)`, `is_required_mapping BOOLEAN NOT NULL DEFAULT false`.
- Unique: `UQ (template_version_id, pdf_element_id)`.

---

### 3.4 Customers & Products (Module 7)

#### `customers` *(Mandatory PRD)*
- `id UUID PK`, `customer_code VARCHAR(50) UNIQUE NOT NULL`, `name VARCHAR(200) NOT NULL`, `customer_type VARCHAR(30) NOT NULL CHECK (customer_type IN ('B2B','B2C','EXPORT','GOVERNMENT'))`, `email VARCHAR(255)`, `mobile_number VARCHAR(20)`, `gstin VARCHAR(15)`, `pan VARCHAR(10)`, `billing_address TEXT NOT NULL`, `shipping_address TEXT`, `state_code VARCHAR(5) NOT NULL`, `state_name VARCHAR(100) NOT NULL`, `pin_code VARCHAR(10)`, `notes TEXT`, `is_archived BOOLEAN NOT NULL DEFAULT false`, `created_by UUID FK -> users(id)`, `deleted_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- Indexes: `idx_customers_name_trgm` (GIN trigram for fast search), `idx_customers_gstin (gstin) WHERE gstin IS NOT NULL`.

#### `products` *(Mandatory PRD)*
- `id UUID PK`, `sku VARCHAR(80) UNIQUE NOT NULL`, `name VARCHAR(200) NOT NULL`, `description TEXT`, `hsn_sac VARCHAR(16)`, `category VARCHAR(100)`, `unit VARCHAR(30) NOT NULL DEFAULT 'NOS'`, `selling_price NUMERIC(18,4) NOT NULL CHECK (selling_price >= 0)`, `cost_price NUMERIC(18,4) CHECK (cost_price >= 0)`, `gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00 CHECK (gst_rate >= 0 AND gst_rate <= 100)`, `tax_preference VARCHAR(30) NOT NULL DEFAULT 'TAXABLE' CHECK (tax_preference IN ('TAXABLE','EXEMPT','NIL_RATED','NON_GST'))`, `discount_settings JSONB NOT NULL DEFAULT '{}'`, `is_active BOOLEAN NOT NULL DEFAULT true`, `deleted_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.

---

### 3.5 Invoices, Numbering, Items & Snapshots (Modules 5, 6 & 7)

#### `invoice_sequences` *(Mandatory PRD)*
- `id UUID PK`, `sequence_key VARCHAR(80) UNIQUE NOT NULL`, `branch_id UUID FK -> branches(id) NULLABLE`, `prefix VARCHAR(30) NOT NULL DEFAULT 'INV/'`, `suffix VARCHAR(30) NOT NULL DEFAULT ''`, `financial_year VARCHAR(15) NOT NULL`, `starting_number INTEGER NOT NULL DEFAULT 1`, `next_number INTEGER NOT NULL DEFAULT 1`, `digit_count INTEGER NOT NULL DEFAULT 4`, `reset_rule VARCHAR(20) NOT NULL CHECK (reset_rule IN ('FINANCIAL_YEAR','CALENDAR_YEAR','MONTHLY','NEVER'))`, `last_reset_period VARCHAR(20)`, `is_active BOOLEAN NOT NULL DEFAULT true`.

#### `invoices` *(Mandatory PRD)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | |
| `invoice_number` | `VARCHAR(80)` | `UNIQUE NULLABLE` | Assigned atomically on Finalize/Issue; NULL while `DRAFT` |
| `template_id` | `UUID` | `FK -> templates(id) NOT NULL` | |
| `template_version_id` | `UUID` | `FK -> template_versions(id) NOT NULL` | Pinned version |
| `customer_id` | `UUID` | `FK -> customers(id) NOT NULL` | |
| `branch_id` | `UUID` | `FK -> branches(id) NULLABLE` | |
| `sequence_id` | `UUID` | `FK -> invoice_sequences(id) NULLABLE` | |
| `created_by` | `UUID` | `FK -> users(id) NOT NULL` | |
| `document_status` | `VARCHAR(20)` | `NOT NULL CHECK (document_status IN ('DRAFT','FINALIZED','ISSUED','CANCELLED'))` | |
| `payment_status` | `VARCHAR(20)` | `NOT NULL CHECK (payment_status IN ('UNPAID','PARTIALLY_PAID','PAID','OVERDUE','OVERPAID'))` | |
| `invoice_date` | `DATE` | `NOT NULL` | |
| `due_date` | `DATE` | | |
| `place_of_supply_code` | `VARCHAR(5)` | `NOT NULL` | |
| `is_reverse_charge` | `BOOLEAN` | `NOT NULL DEFAULT false` | |
| `currency_code` | `VARCHAR(3)` | `NOT NULL DEFAULT 'INR'` | |
| `exchange_rate` | `NUMERIC(14,6)` | `NOT NULL DEFAULT 1.000000` | |
| `subtotal_amount` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `discount_amount` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `taxable_amount` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `cgst_amount` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `sgst_amount` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `igst_amount` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `utgst_amount` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `additional_charges` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `rounding_adjustment` | `NUMERIC(10,2)` | `NOT NULL DEFAULT 0` | |
| `grand_total` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `paid_amount` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `outstanding_amount` | `NUMERIC(18,2)` | `NOT NULL DEFAULT 0` | |
| `dynamic_field_values` | `JSONB` | `NOT NULL DEFAULT '{}'` | Custom template field entries |
| `latest_pdf_file_id` | `UUID` | `FK -> files(id) NULLABLE` | |
| `finalized_at` | `TIMESTAMPTZ` | | |
| `issued_at` | `TIMESTAMPTZ` | | |
| `cancelled_at` | `TIMESTAMPTZ` | | |
| `cancel_reason` | `TEXT` | | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

- Indexes: `idx_invoices_doc_pay_status (document_status, payment_status)`, `idx_invoices_date (invoice_date DESC)`, `idx_invoices_customer (customer_id)`, `idx_invoices_creator (created_by)`.

#### `invoice_items` *(Mandatory PRD)*
- `id UUID PK`, `invoice_id UUID FK -> invoices(id) ON DELETE CASCADE`, `product_id UUID FK -> products(id) NULLABLE`, `line_order INTEGER NOT NULL`, `item_name VARCHAR(250) NOT NULL`, `description TEXT`, `hsn_sac VARCHAR(16)`, `quantity NUMERIC(14,4) NOT NULL`, `unit VARCHAR(30)`, `unit_price NUMERIC(18,4) NOT NULL`, `discount_type VARCHAR(15) DEFAULT 'NONE'`, `discount_value NUMERIC(18,4) DEFAULT 0`, `discount_amount NUMERIC(18,2) DEFAULT 0`, `gst_rate NUMERIC(5,2) NOT NULL DEFAULT 0`, `tax_treatment VARCHAR(20) NOT NULL DEFAULT 'TAXABLE'`, `is_tax_inclusive BOOLEAN NOT NULL DEFAULT false`, `taxable_amount NUMERIC(18,2) NOT NULL`, `cgst_amount NUMERIC(18,2) NOT NULL DEFAULT 0`, `sgst_amount NUMERIC(18,2) NOT NULL DEFAULT 0`, `igst_amount NUMERIC(18,2) NOT NULL DEFAULT 0`, `utgst_amount NUMERIC(18,2) NOT NULL DEFAULT 0`, `line_total NUMERIC(18,2) NOT NULL`, `custom_columns JSONB NOT NULL DEFAULT '{}'`.

#### `invoice_snapshots` *(Mandatory PRD)*
- `id UUID PK`, `invoice_id UUID UNIQUE FK -> invoices(id) NOT NULL`, `snapshot_version INTEGER NOT NULL DEFAULT 1`, `company_snapshot JSONB NOT NULL`, `customer_snapshot JSONB NOT NULL`, `template_version_snapshot JSONB NOT NULL`, `calculation_breakdown JSONB NOT NULL`, `rendered_payload JSONB NOT NULL`, `amount_in_words VARCHAR(500) NOT NULL`, `captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- **Database Trigger / Rule**: `BEFORE UPDATE OR DELETE ON invoice_snapshots` raises exception so finalized historical snapshots are strictly immutable.

---

### 3.6 Payments & Credit/Debit Notes (Modules 7 & 8)

#### `payments` *(Mandatory PRD)*
- `id UUID PK`, `invoice_id UUID FK -> invoices(id) NOT NULL`, `payment_number VARCHAR(60) UNIQUE NOT NULL`, `payment_date DATE NOT NULL`, `amount NUMERIC(18,2) NOT NULL CHECK (amount > 0)`, `payment_method VARCHAR(30) NOT NULL`, `transaction_reference VARCHAR(120)`, `notes TEXT`, `receipt_file_id UUID FK -> files(id)`, `recorded_by UUID FK -> users(id) NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- Index: `idx_payments_invoice_date (invoice_id, payment_date DESC)`.

#### `credit_debit_notes` *(Mandatory PRD: `credit_notes / debit_notes`)* & `credit_debit_note_items` *(Proposed)*
- `credit_debit_notes`: `id UUID PK`, `note_number VARCHAR(80) UNIQUE NOT NULL`, `note_type VARCHAR(15) NOT NULL CHECK (note_type IN ('CREDIT_NOTE','DEBIT_NOTE'))`, `original_invoice_id UUID FK -> invoices(id) NOT NULL`, `customer_id UUID FK -> customers(id) NOT NULL`, `note_date DATE NOT NULL`, `reason TEXT NOT NULL`, `status VARCHAR(20) NOT NULL CHECK (status IN ('DRAFT','ISSUED','CANCELLED'))`, `subtotal_amount NUMERIC(18,2) NOT NULL`, `tax_amount NUMERIC(18,2) NOT NULL`, `total_amount NUMERIC(18,2) NOT NULL`, `pdf_file_id UUID FK -> files(id)`, `created_by UUID FK -> users(id) NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- `credit_debit_note_items`: `id UUID PK`, `note_id UUID FK -> credit_debit_notes(id) ON DELETE CASCADE`, `invoice_item_id UUID FK -> invoice_items(id)`, `description TEXT NOT NULL`, `hsn_sac VARCHAR(16)`, `quantity NUMERIC(14,4) NOT NULL`, `unit_price NUMERIC(18,4) NOT NULL`, `gst_rate NUMERIC(5,2) NOT NULL`, `taxable_amount NUMERIC(18,2) NOT NULL`, `tax_amount NUMERIC(18,2) NOT NULL`, `line_total NUMERIC(18,2) NOT NULL`.

---

### 3.7 Files, Notifications, Audit Logs & Advanced Tables (Module 10)

#### `files` *(Mandatory PRD)*
- `id UUID PK`, `entity_type VARCHAR(40) NOT NULL`, `entity_id UUID NOT NULL`, `file_kind VARCHAR(40) NOT NULL`, `original_name VARCHAR(255) NOT NULL`, `mime_type VARCHAR(100) NOT NULL`, `file_size_bytes BIGINT NOT NULL`, `storage_provider VARCHAR(20) NOT NULL CHECK (storage_provider IN ('GCS','S3','LOCAL_DEV'))`, `storage_key VARCHAR(500) UNIQUE NOT NULL`, `checksum_sha256 VARCHAR(64) NOT NULL`, `version_number INTEGER NOT NULL DEFAULT 1`, `is_private BOOLEAN NOT NULL DEFAULT true`, `uploaded_by UUID FK -> users(id)`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.

#### `notifications` *(Mandatory PRD)*
- `id UUID PK`, `user_id UUID FK -> users(id) NOT NULL`, `event_type VARCHAR(50) NOT NULL`, `channel VARCHAR(20) NOT NULL CHECK (channel IN ('IN_APP','EMAIL','SMS','WHATSAPP'))`, `title VARCHAR(200) NOT NULL`, `message TEXT NOT NULL`, `metadata JSONB NOT NULL DEFAULT '{}'`, `delivery_status VARCHAR(20) NOT NULL CHECK (delivery_status IN ('PENDING','SENT','FAILED'))`, `read_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- Index: `idx_notifications_user_unread (user_id, created_at DESC) WHERE read_at IS NULL`.

#### `audit_logs` *(Mandatory PRD)*
- `id UUID PK`, `actor_user_id UUID FK -> users(id) NULLABLE`, `action VARCHAR(80) NOT NULL`, `entity_type VARCHAR(50) NOT NULL`, `entity_id UUID`, `before_state JSONB`, `after_state JSONB`, `ip_address INET`, `user_agent TEXT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- **Append-Only Guarantee**: Revoke `UPDATE` and `DELETE` grants on `audit_logs` for the application DB role.
- Indexes: `idx_audit_entity (entity_type, entity_id, created_at DESC)`, `idx_audit_actor (actor_user_id, created_at DESC)`.

#### `recurring_invoice_schedules`, `exchange_rates`, `background_jobs` *(Proposed Phase 7 / Infra)*
- `recurring_invoice_schedules`: `id UUID PK`, `schedule_name VARCHAR(150)`, `template_version_id UUID FK -> template_versions(id)`, `customer_id UUID FK -> customers(id)`, `frequency VARCHAR(20) CHECK (frequency IN ('DAILY','WEEKLY','MONTHLY','YEARLY'))`, `start_date DATE`, `end_date DATE`, `next_run_date DATE`, `payload_template JSONB`, `auto_email BOOLEAN DEFAULT false`, `is_active BOOLEAN DEFAULT true`, `created_by UUID FK -> users(id)`.
- `exchange_rates`: `id UUID PK`, `base_currency VARCHAR(3)`, `target_currency VARCHAR(3)`, `rate NUMERIC(14,6)`, `effective_date DATE`.
- `background_jobs`: Used when Redis is omitted; `id UUID PK`, `job_type VARCHAR(60)`, `payload JSONB`, `status VARCHAR(20)`, `attempts INTEGER DEFAULT 0`, `run_at TIMESTAMPTZ DEFAULT NOW()`, `last_error TEXT`.

---

## 4. Database Migration & Seeding Strategy
- **Tooling**: Forward-only SQL migrations (`node-pg-migrate` or `Prisma Migrate` / `Knex` SQL migrations) stored in `backend/src/db/migrations/` with checksum tracking.
- **Zero-Downtime Discipline**: Additive columns/indexes first; never drop/rename live columns without transitional views or backfills.
- **Seed Script (`backend/src/db/seeds/`)**: Idempotent seeding of the 4 system roles, canonical permission catalog, default role-permission matrix, 11 template categories, initial Indian GST state code table, and first bootstrap `Company Administrator` account (configured via env vars).
