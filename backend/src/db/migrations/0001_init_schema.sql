-- ============================================================================
-- 0001_init_schema.sql
-- PostgreSQL 16+ Schema for Dynamic Invoice Generator & Business Management
-- Single-company internal architecture (no SaaS tenant tables).
-- ============================================================================

-- PostgreSQL 13+ has gen_random_uuid() built into core (no pgcrypto extension required)

-- 1. Roles & Permissions
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(80) UNIQUE NOT NULL,
  module VARCHAR(50) NOT NULL,
  action VARCHAR(50) NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  allowed BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  mobile_number VARCHAR(20),
  password_hash VARCHAR(255),
  google_id VARCHAR(255) UNIQUE,
  department VARCHAR(100),
  designation VARCHAR(100),
  role_id UUID NOT NULL REFERENCES roles(id),
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('INVITED','ACTIVE','INACTIVE')),
  email_verified BOOLEAN NOT NULL DEFAULT false,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_login_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role_id, status);

CREATE TABLE IF NOT EXISTS user_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  allowed BOOLEAN NOT NULL,
  UNIQUE (user_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) UNIQUE NOT NULL,
  ip_address VARCHAR(64),
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Company & Numbering
CREATE TABLE IF NOT EXISTS company_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name VARCHAR(200) NOT NULL,
  registered_name VARCHAR(200) NOT NULL,
  gstin VARCHAR(15),
  pan VARCHAR(10),
  address TEXT NOT NULL,
  state_code VARCHAR(5) NOT NULL,
  state_name VARCHAR(100) NOT NULL,
  pin_code VARCHAR(10) NOT NULL,
  phone VARCHAR(30),
  email VARCHAR(255),
  website VARCHAR(255),
  bank_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  upi_id VARCHAR(100),
  signatory_name VARCHAR(150),
  logo_file_id UUID,
  signature_file_id UUID,
  invoice_defaults JSONB NOT NULL DEFAULT '{}'::jsonb,
  tax_defaults JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoice_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_key VARCHAR(80) UNIQUE NOT NULL,
  prefix VARCHAR(30) NOT NULL DEFAULT 'INV/',
  suffix VARCHAR(30) NOT NULL DEFAULT '',
  financial_year VARCHAR(15) NOT NULL,
  starting_number INTEGER NOT NULL DEFAULT 1,
  next_number INTEGER NOT NULL DEFAULT 1,
  digit_count INTEGER NOT NULL DEFAULT 4,
  reset_rule VARCHAR(20) NOT NULL DEFAULT 'FINANCIAL_YEAR',
  last_reset_period VARCHAR(20),
  is_active BOOLEAN NOT NULL DEFAULT true
);

-- 3. Dynamic Templates
CREATE TABLE IF NOT EXISTS template_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  category_id UUID NOT NULL REFERENCES template_categories(id),
  active_version_id UUID,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  supports_gst BOOLEAN NOT NULL DEFAULT true,
  default_currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  paper_size VARCHAR(20) NOT NULL DEFAULT 'A4',
  orientation VARCHAR(20) NOT NULL DEFAULT 'portrait',
  accent_color VARCHAR(20) NOT NULL DEFAULT '#155EEF',
  allowed_role_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID NOT NULL REFERENCES users(id),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_templates_status_cat ON templates(status, category_id);

CREATE TABLE IF NOT EXISTS template_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','SUPERSEDED','ARCHIVED')),
  layout_config JSONB NOT NULL DEFAULT '[]'::jsonb,
  theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  change_note TEXT,
  created_by UUID NOT NULL REFERENCES users(id),
  published_by UUID REFERENCES users(id),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (template_id, version_number)
);

CREATE TABLE IF NOT EXISTS template_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_version_id UUID NOT NULL REFERENCES template_versions(id) ON DELETE CASCADE,
  section_key VARCHAR(80) NOT NULL,
  title VARCHAR(150) NOT NULL,
  section_type VARCHAR(20) NOT NULL DEFAULT 'STANDARD' CHECK (section_type IN ('STANDARD','REPEATER')),
  display_order INTEGER NOT NULL,
  columns INTEGER NOT NULL DEFAULT 2,
  is_collapsible BOOLEAN NOT NULL DEFAULT false,
  visibility_rule JSONB,
  UNIQUE (template_version_id, section_key)
);

CREATE TABLE IF NOT EXISTS template_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_version_id UUID NOT NULL REFERENCES template_versions(id) ON DELETE CASCADE,
  section_id UUID NOT NULL REFERENCES template_sections(id) ON DELETE CASCADE,
  field_key VARCHAR(80) NOT NULL,
  label VARCHAR(150) NOT NULL,
  field_type VARCHAR(30) NOT NULL,
  placeholder VARCHAR(255),
  description TEXT,
  is_required BOOLEAN NOT NULL DEFAULT false,
  is_readonly BOOLEAN NOT NULL DEFAULT false,
  include_in_pdf BOOLEAN NOT NULL DEFAULT true,
  include_in_calc BOOLEAN NOT NULL DEFAULT false,
  display_order INTEGER NOT NULL,
  col_span INTEGER NOT NULL DEFAULT 6,
  default_value JSONB,
  options_config JSONB,
  validation_rules JSONB,
  visibility_rule JSONB,
  required_rule JSONB,
  repeater_columns JSONB,
  UNIQUE (template_version_id, field_key)
);

CREATE TABLE IF NOT EXISTS template_calculations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_version_id UUID NOT NULL REFERENCES template_versions(id) ON DELETE CASCADE,
  calc_key VARCHAR(80) NOT NULL,
  formula_name VARCHAR(150) NOT NULL,
  formula_type VARCHAR(30) NOT NULL,
  output_field_key VARCHAR(80) NOT NULL,
  input_field_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
  expression_ast TEXT NOT NULL,
  execution_order INTEGER NOT NULL,
  decimal_precision INTEGER NOT NULL DEFAULT 2,
  rounding_mode VARCHAR(20) NOT NULL DEFAULT 'HALF_UP',
  tax_treatment VARCHAR(30),
  is_visible BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (template_version_id, calc_key)
);

CREATE TABLE IF NOT EXISTS template_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_version_id UUID NOT NULL REFERENCES template_versions(id) ON DELETE CASCADE,
  field_id UUID REFERENCES template_fields(id) ON DELETE SET NULL,
  source_key VARCHAR(120) NOT NULL,
  pdf_element_id VARCHAR(100) NOT NULL,
  label VARCHAR(120) NOT NULL,
  page_number INTEGER NOT NULL DEFAULT 1,
  format_pattern VARCHAR(60),
  is_required_mapping BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (template_version_id, pdf_element_id)
);

-- 4. Customers & Products
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  customer_type VARCHAR(30) NOT NULL,
  email VARCHAR(255),
  mobile_number VARCHAR(20),
  gstin VARCHAR(15),
  pan VARCHAR(10),
  billing_address TEXT NOT NULL,
  shipping_address TEXT,
  state_code VARCHAR(5) NOT NULL,
  state_name VARCHAR(100) NOT NULL,
  pin_code VARCHAR(10) NOT NULL,
  notes TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
CREATE INDEX IF NOT EXISTS idx_customers_gstin ON customers(gstin);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  description TEXT,
  hsn_sac VARCHAR(16) NOT NULL,
  category VARCHAR(100) NOT NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'NOS',
  selling_price NUMERIC(18,4) NOT NULL CHECK (selling_price >= 0),
  cost_price NUMERIC(18,4) CHECK (cost_price >= 0),
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18 CHECK (gst_rate >= 0 AND gst_rate <= 100),
  tax_preference VARCHAR(30) NOT NULL DEFAULT 'TAXABLE',
  default_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);

-- 5. Invoices, Items, Snapshots, Payments & Credit/Debit Notes
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number VARCHAR(80) UNIQUE,
  template_id UUID NOT NULL REFERENCES templates(id),
  template_version_id UUID NOT NULL REFERENCES template_versions(id),
  customer_id UUID NOT NULL REFERENCES customers(id),
  sequence_id UUID REFERENCES invoice_sequences(id),
  created_by UUID NOT NULL REFERENCES users(id),
  document_status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' CHECK (document_status IN ('DRAFT','FINALIZED','ISSUED','CANCELLED')),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'UNPAID' CHECK (payment_status IN ('UNPAID','PARTIALLY_PAID','PAID','OVERDUE','OVERPAID')),
  invoice_date DATE NOT NULL,
  due_date DATE,
  place_of_supply_code VARCHAR(5) NOT NULL,
  is_reverse_charge BOOLEAN NOT NULL DEFAULT false,
  currency_code VARCHAR(3) NOT NULL DEFAULT 'INR',
  exchange_rate NUMERIC(14,6) NOT NULL DEFAULT 1,
  invoice_discount_type VARCHAR(15) NOT NULL DEFAULT 'NONE',
  invoice_discount_value NUMERIC(18,4) NOT NULL DEFAULT 0,
  subtotal_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  taxable_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  cgst_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  utgst_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  additional_charges NUMERIC(18,2) NOT NULL DEFAULT 0,
  rounding_adjustment NUMERIC(10,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(18,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  outstanding_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  dynamic_field_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT,
  terms_and_conditions TEXT,
  latest_pdf_file_id UUID,
  finalized_at TIMESTAMPTZ,
  issued_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(document_status, payment_status);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_creator ON invoices(created_by);

CREATE TABLE IF NOT EXISTS invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  line_order INTEGER NOT NULL,
  item_name VARCHAR(250) NOT NULL,
  description TEXT,
  hsn_sac VARCHAR(16) NOT NULL,
  quantity NUMERIC(14,4) NOT NULL,
  unit VARCHAR(30) NOT NULL,
  unit_price NUMERIC(18,4) NOT NULL,
  discount_type VARCHAR(15) NOT NULL DEFAULT 'NONE',
  discount_value NUMERIC(18,4) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  tax_treatment VARCHAR(20) NOT NULL DEFAULT 'TAXABLE',
  is_tax_inclusive BOOLEAN NOT NULL DEFAULT false,
  taxable_amount NUMERIC(18,2) NOT NULL,
  cgst_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  utgst_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  line_total NUMERIC(18,2) NOT NULL,
  custom_columns JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS invoice_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID UNIQUE NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  snapshot_version INTEGER NOT NULL DEFAULT 1,
  company_snapshot JSONB NOT NULL,
  customer_snapshot JSONB NOT NULL,
  template_version_snapshot JSONB NOT NULL,
  calculation_breakdown JSONB NOT NULL,
  rendered_payload JSONB NOT NULL,
  amount_in_words VARCHAR(500) NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Immutability guard on invoice_snapshots
CREATE OR REPLACE FUNCTION prevent_snapshot_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'invoice_snapshots are immutable and cannot be updated or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_invoice_snapshots ON invoice_snapshots;
CREATE TRIGGER trg_immutable_invoice_snapshots
  BEFORE UPDATE OR DELETE ON invoice_snapshots
  FOR EACH ROW EXECUTE FUNCTION prevent_snapshot_mutation();

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id),
  payment_number VARCHAR(60) UNIQUE NOT NULL,
  payment_date DATE NOT NULL,
  amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
  payment_method VARCHAR(30) NOT NULL,
  transaction_reference VARCHAR(120),
  notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED','REVERSED')),
  reversal_reason TEXT,
  receipt_file_id UUID,
  recorded_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_invoice_date ON payments(invoice_id, payment_date);

CREATE TABLE IF NOT EXISTS credit_debit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  note_number VARCHAR(80) UNIQUE NOT NULL,
  note_type VARCHAR(15) NOT NULL CHECK (note_type IN ('CREDIT_NOTE','DEBIT_NOTE')),
  original_invoice_id UUID NOT NULL REFERENCES invoices(id),
  customer_id UUID NOT NULL REFERENCES customers(id),
  note_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ISSUED',
  subtotal_amount NUMERIC(18,2) NOT NULL,
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 18,
  tax_amount NUMERIC(18,2) NOT NULL,
  total_amount NUMERIC(18,2) NOT NULL,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Files, Notifications, Audit Logs & Background Jobs
CREATE TABLE IF NOT EXISTS files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(40) NOT NULL,
  entity_id UUID NOT NULL,
  file_kind VARCHAR(40) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  storage_provider VARCHAR(20) NOT NULL DEFAULT 'LOCAL_PRIVATE',
  storage_key VARCHAR(500) UNIQUE NOT NULL,
  checksum_sha256 VARCHAR(64) NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1,
  is_private BOOLEAN NOT NULL DEFAULT true,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_files_entity ON files(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type VARCHAR(50) NOT NULL,
  channel VARCHAR(20) NOT NULL DEFAULT 'IN_APP',
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  link_to VARCHAR(255),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  delivery_status VARCHAR(20) NOT NULL DEFAULT 'SENT',
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(100),
  summary TEXT NOT NULL,
  before_state JSONB,
  after_state JSONB,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS background_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type VARCHAR(60) NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON background_jobs(status, run_at);
