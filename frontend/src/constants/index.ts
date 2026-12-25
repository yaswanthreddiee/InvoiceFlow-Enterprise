import type { PermissionMeta, SystemRoleCode, TemplateCategoryCode } from '@/types';

export const INDIAN_STATES: Array<{ code: string; name: string; isUt?: boolean }> = [
  { code: '01', name: 'Jammu and Kashmir', isUt: true },
  { code: '04', name: 'Chandigarh', isUt: true },
  { code: '07', name: 'Delhi' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '19', name: 'West Bengal' },
  { code: '24', name: 'Gujarat' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '35', name: 'Andaman and Nicobar Islands', isUt: true },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
];

export const GST_RATES = [0, 5, 12, 18, 28];

export const CURRENCIES = [
  { code: 'INR', symbol: '₹', label: 'INR (₹) — Indian Rupee' },
  { code: 'USD', symbol: '$', label: 'USD ($) — US Dollar' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro' },
];

export const TEMPLATE_CATEGORIES: Array<{ code: TemplateCategoryCode; label: string }> = [
  { code: 'GST_TAX_INVOICE', label: 'GST Tax Invoice' },
  { code: 'SALES_INVOICE', label: 'Sales Invoice' },
  { code: 'SERVICE_INVOICE', label: 'Service Invoice' },
  { code: 'PROFORMA_INVOICE', label: 'Proforma Invoice' },
  { code: 'PURCHASE_INVOICE', label: 'Purchase Invoice' },
  { code: 'ESTIMATE_QUOTATION', label: 'Estimate / Quotation' },
  { code: 'PAYMENT_RECEIPT', label: 'Payment Receipt' },
  { code: 'CREDIT_NOTE', label: 'Credit Note' },
  { code: 'DEBIT_NOTE', label: 'Debit Note' },
  { code: 'DELIVERY_CHALLAN', label: 'Delivery Challan' },
  { code: 'GENERAL_INVOICE', label: 'General Invoice' },
];

export const ROLE_LABELS: Record<SystemRoleCode, string> = {
  COMPANY_ADMIN: 'Company Administrator',
  TEMPLATE_MANAGER: 'Template Manager',
  ACCOUNTS_MANAGER: 'Accounts Manager',
  EMPLOYEE: 'Employee / Invoice Operator',
};

export const PERMISSION_CATALOG: PermissionMeta[] = [
  { code: 'employees:read', module: 'Employees & Roles', action: 'View Employees', description: 'View employee directory and details' },
  { code: 'employees:write', module: 'Employees & Roles', action: 'Manage Employees', description: 'Create, edit, activate/deactivate employees' },
  { code: 'roles:manage', module: 'Employees & Roles', action: 'Configure Roles & Permissions', description: 'Modify role permission matrix' },
  { code: 'company:manage', module: 'Company & Settings', action: 'Edit Company Profile', description: 'Update company logo, GSTIN, bank and address' },
  { code: 'settings:manage', module: 'Company & Settings', action: 'Manage App & Numbering', description: 'Configure invoice numbering, FY, and app settings' },
  { code: 'audit:read', module: 'Security & Audit', action: 'View Audit Logs', description: 'Inspect immutable activity history' },
  { code: 'templates:read_published', module: 'Templates', action: 'View Published Gallery', description: 'Browse published templates and generate forms' },
  { code: 'templates:write', module: 'Templates', action: 'Build & Edit Templates', description: 'Create, duplicate and edit draft templates' },
  { code: 'templates:publish', module: 'Templates', action: 'Publish & Rollback', description: 'Publish template versions to employee gallery' },
  { code: 'templates:archive', module: 'Templates', action: 'Archive Templates', description: 'Archive obsolete templates' },
  { code: 'customers:read', module: 'Customers', action: 'View Customers', description: 'Search and view customer profiles' },
  { code: 'customers:write', module: 'Customers', action: 'Manage Customers', description: 'Create and edit customer records' },
  { code: 'products:read', module: 'Products & Services', action: 'View Catalog', description: 'View products, HSN/SAC, and selling price' },
  { code: 'products:read_cost', module: 'Products & Services', action: 'View Cost Price', description: 'Access restricted product cost price' },
  { code: 'products:write', module: 'Products & Services', action: 'Manage Products', description: 'Create and update product/service catalog' },
  { code: 'invoices:write_draft', module: 'Invoices', action: 'Create & Edit Drafts', description: 'Create invoices and update drafts' },
  { code: 'invoices:finalize', module: 'Invoices', action: 'Finalize & Issue', description: 'Assign invoice number and issue final invoice' },
  { code: 'invoices:read_all', module: 'Invoices', action: 'View All Invoices', description: 'View company-wide invoices' },
  { code: 'invoices:read_own', module: 'Invoices', action: 'View Own Invoices', description: 'View invoices created by self' },
  { code: 'invoices:pdf', module: 'Invoices', action: 'Download / Print / Share PDF', description: 'Access invoice PDFs and share actions' },
  { code: 'invoices:delete_draft', module: 'Invoices', action: 'Delete Draft Invoices', description: 'Permanently delete unfinalized draft invoices' },
  { code: 'invoices:cancel', module: 'Invoices', action: 'Cancel / Void Invoices', description: 'Void issued invoices with reason' },
  { code: 'notes:read', module: 'Credit & Debit Notes', action: 'View Notes', description: 'View credit and debit notes' },
  { code: 'notes:write', module: 'Credit & Debit Notes', action: 'Issue Notes', description: 'Create credit and debit notes' },
  { code: 'payments:read', module: 'Payments', action: 'View Payment Information', description: 'View payment status, summaries, and payment dashboard' },
  { code: 'payments:write', module: 'Payments', action: 'Record Payment', description: 'Record customer payments against invoices' },
  { code: 'payments:mark_paid', module: 'Payments', action: 'Mark Invoice as Paid', description: 'Record settling payment to mark an invoice as Paid' },
  { code: 'payments:partial', module: 'Payments', action: 'Record Partial Payment', description: 'Record partial installments before full settlement' },
  { code: 'payments:history', module: 'Payments', action: 'View Payment History', description: 'View payment transaction history and receipts' },
  { code: 'reports:financial', module: 'Reports & Analytics', action: 'View Financial Reports', description: 'Access sales, GST, and outstanding reports' },
  { code: 'reports:export', module: 'Reports & Analytics', action: 'Export Reports', description: 'Export CSV, Excel, and PDF reports' },
];
