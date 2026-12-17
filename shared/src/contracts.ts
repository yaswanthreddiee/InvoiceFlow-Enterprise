/**
 * Shared Domain Contracts & Enums
 * Single source of truth for Frontend, Backend, and Worker TypeScript types.
 * Derived from Dynamic_Invoice_Generator_PRD_v1.1.pdf.
 */

export type SystemRoleCode =
  | 'COMPANY_ADMIN'
  | 'TEMPLATE_MANAGER'
  | 'ACCOUNTS_MANAGER'
  | 'EMPLOYEE';

export type UserStatus = 'INVITED' | 'ACTIVE' | 'INACTIVE';

export type TemplateCategoryCode =
  | 'GST_TAX_INVOICE'
  | 'SALES_INVOICE'
  | 'SERVICE_INVOICE'
  | 'PROFORMA_INVOICE'
  | 'PURCHASE_INVOICE'
  | 'ESTIMATE_QUOTATION'
  | 'PAYMENT_RECEIPT'
  | 'CREDIT_NOTE'
  | 'DEBIT_NOTE'
  | 'DELIVERY_CHALLAN'
  | 'GENERAL_INVOICE';

export type TemplateStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type TemplateVersionStatus = 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED' | 'ARCHIVED';
export type PaperSize = 'A4' | 'A5' | 'LETTER' | 'CUSTOM';

export type DynamicFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'email'
  | 'phone'
  | 'address'
  | 'date'
  | 'dropdown'
  | 'radio'
  | 'checkbox'
  | 'gstin'
  | 'pan'
  | 'repeater'
  | 'file'
  | 'image'
  | 'calculated'
  | 'hidden';

export type FormulaType = 'ARITHMETIC' | 'SUM_REPEATER' | 'GST_ENGINE' | 'CONDITIONAL';
export type RoundingMode = 'HALF_UP' | 'CEIL' | 'FLOOR' | 'NONE';

export type InvoiceDocumentStatus = 'DRAFT' | 'FINALIZED' | 'ISSUED' | 'CANCELLED';
export type InvoicePaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'OVERPAID';

export type TaxTreatment = 'TAXABLE' | 'EXEMPT' | 'NIL_RATED' | 'NON_GST';
export type DiscountType = 'NONE' | 'FIXED' | 'PERCENT';

export type PaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CARD' | 'CHEQUE' | 'OTHER';

export interface VisibilityCondition {
  field: string;
  op: 'eq' | 'neq' | 'in' | 'gt' | 'lt' | 'isEmpty' | 'isNotEmpty';
  value?: unknown;
}

export interface VisibilityRule {
  operator: 'AND' | 'OR';
  conditions: VisibilityCondition[];
}

export interface GstCalculationBreakdown {
  taxMode: 'INTRA_STATE_CGST_SGST' | 'INTRA_STATE_CGST_UTGST' | 'INTER_STATE_IGST' | 'EXEMPT_OR_ZERO';
  subtotalAmount: string;
  discountAmount: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  utgstAmount: string;
  totalTaxAmount: string;
  additionalCharges: string;
  roundingAdjustment: string;
  grandTotal: string;
  amountInWords: string;
}
