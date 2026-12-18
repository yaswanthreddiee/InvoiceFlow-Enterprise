import type {
  DiscountType,
  DynamicFieldType,
  FormulaType,
  GstCalculationBreakdown,
  InvoiceDocumentStatus,
  InvoicePaymentStatus,
  PaperSize,
  PaymentMethod,
  RoundingMode,
  SystemRoleCode,
  TaxTreatment,
  TemplateCategoryCode,
  TemplateStatus,
  TemplateVersionStatus,
  UserStatus,
  VisibilityCondition,
  VisibilityRule,
} from '@shared/contracts';

export type {
  DiscountType,
  DynamicFieldType,
  FormulaType,
  GstCalculationBreakdown,
  InvoiceDocumentStatus,
  InvoicePaymentStatus,
  PaperSize,
  PaymentMethod,
  RoundingMode,
  SystemRoleCode,
  TaxTreatment,
  TemplateCategoryCode,
  TemplateStatus,
  TemplateVersionStatus,
  UserStatus,
  VisibilityCondition,
  VisibilityRule,
};

export type ExtendedFieldType = DynamicFieldType | 'product_selector' | 'customer_selector';

export type PermissionCode =
  | 'employees:read'
  | 'employees:write'
  | 'roles:manage'
  | 'company:manage'
  | 'settings:manage'
  | 'audit:read'
  | 'templates:read_published'
  | 'templates:write'
  | 'templates:publish'
  | 'templates:archive'
  | 'customers:read'
  | 'customers:write'
  | 'products:read'
  | 'products:read_cost'
  | 'products:write'
  | 'invoices:write_draft'
  | 'invoices:finalize'
  | 'invoices:read_all'
  | 'invoices:read_own'
  | 'invoices:pdf'
  | 'invoices:delete_draft'
  | 'invoices:cancel'
  | 'notes:read'
  | 'notes:write'
  | 'payments:read'
  | 'payments:write'
  | 'payments:mark_paid'
  | 'payments:partial'
  | 'payments:history'
  | 'reports:financial'
  | 'reports:export';

export interface UserPreferences {
  themeMode: 'light' | 'dark';
  accentColor: string;
  language: 'en' | 'hi' | 'te';
  timezone: string;
  notifications: {
    inApp: boolean;
    email: boolean;
    sms: boolean;
    whatsapp: boolean;
  };
}

export interface UserProfile {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  mobileNumber: string;
  department: string;
  designation: string;
  roleId: string;
  roleCode: SystemRoleCode;
  roleName: string;
  status: UserStatus;
  emailVerified: boolean;
  permissions: PermissionCode[];
  preferences: UserPreferences;
  lastLoginAt?: string;
  createdAt: string;
}

export interface RoleDefinition {
  id: string;
  code: SystemRoleCode | string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: PermissionCode[];
}

export interface PermissionMeta {
  code: PermissionCode;
  module: string;
  action: string;
  description: string;
}

export interface CompanyProfile {
  id: string;
  companyName: string;
  registeredName: string;
  gstin: string;
  pan: string;
  address: string;
  stateCode: string;
  stateName: string;
  pinCode: string;
  phone: string;
  email: string;
  website: string;
  logoDataUrl?: string;
  signatureDataUrl?: string;
  signatoryName: string;
  upiId: string;
  bankDetails: {
    bankName: string;
    accountName: string;
    accountNumberMasked: string;
    ifsc: string;
    branch: string;
  };
  invoiceDefaults: {
    defaultCurrency: string;
    financialYearStartMonth: number;
    defaultPaymentTerms: string;
    defaultFooter: string;
    roundingMode: RoundingMode;
    amountInWordsFormat: 'INDIAN' | 'INTERNATIONAL';
    accentColor: string;
    defaultThemeMode: 'light' | 'dark';
    defaultSacCode?: string;
    sacCategoryLabel?: string;
  };
  numberingConfig: {
    prefix: string;
    suffix: string;
    financialYearFormat: 'YYYY-YY' | 'YY-YY';
    startingNumber: number;
    nextNumber: number;
    digitCount: number;
    resetRule: 'FINANCIAL_YEAR' | 'CALENDAR_YEAR' | 'MONTHLY' | 'NEVER';
  };
  templateNumberingConfigs?: Record<
    string,
    {
      prefix: string;
      suffix: string;
      startingNumber: number;
      nextNumber: number;
      digitCount: number;
      resetRule: 'FINANCIAL_YEAR' | 'CALENDAR_YEAR' | 'MONTHLY' | 'NEVER';
    }
  >;
}

export interface FieldOption {
  label: string;
  value: string;
}

export interface FieldValidationRules {
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minRows?: number;
  maxRows?: number;
}

export interface RepeaterColumnConfig {
  key: string;
  label: string;
  type: 'product_lookup' | 'text' | 'number' | 'dropdown' | 'calculated';
  required?: boolean;
  visible: boolean;
  showInPdf?: boolean;
  options?: string[];
  defaultValue?: string | number;
  width?: number;
}

export interface TemplateFieldConfig {
  id: string;
  sectionId: string;
  fieldKey: string;
  label: string;
  fieldType: ExtendedFieldType;
  placeholder?: string;
  description?: string;
  isRequired: boolean;
  isReadOnly: boolean;
  includeInPdf: boolean;
  includeInCalc: boolean;
  displayOrder: number;
  colSpan?: 4 | 6 | 12;
  defaultValue?: unknown;
  options?: FieldOption[];
  validationRules?: FieldValidationRules;
  visibilityRule?: VisibilityRule;
  requiredRule?: VisibilityRule;
  repeaterColumns?: RepeaterColumnConfig[];
}

export interface TemplateSectionConfig {
  id: string;
  sectionKey: string;
  title: string;
  sectionType: 'STANDARD' | 'REPEATER';
  displayOrder: number;
  columns: 1 | 2 | 3;
  isCollapsible: boolean;
  visibilityRule?: VisibilityRule;
}

export interface TemplateCalculationConfig {
  id: string;
  calcKey: string;
  formulaName: string;
  formulaType: FormulaType;
  outputFieldKey: string;
  inputFieldKeys: string[];
  expressionAst: string;
  executionOrder: number;
  decimalPrecision: number;
  roundingMode: RoundingMode;
  taxTreatment?: TaxTreatment;
  isVisible: boolean;
}

export type PdfBlockType =
  | 'COMPANY_LOGO'
  | 'COMPANY_DETAILS'
  | 'INVOICE_TITLE'
  | 'INVOICE_METADATA'
  | 'CUSTOMER_DETAILS'
  | 'DYNAMIC_PANEL'
  | 'PRODUCT_TABLE'
  | 'TAX_SUMMARY'
  | 'PAYMENT_DETAILS'
  | 'TERMS_AND_CONDITIONS'
  | 'SIGNATURE_AREA'
  | 'FOOTER';

export type PdfBlockStyleVariant = 'DEFAULT' | 'PILL_BADGE' | 'PANEL_MUTED' | 'PANEL_ACCENT';

export interface PdfLayoutBlock {
  id: string;
  type: PdfBlockType;
  label: string;
  visible: boolean;
  order: number;
  zone: 'HEADER' | 'BODY' | 'FOOTER';
  alignment: 'left' | 'center' | 'right';
  widthPercent: number;
  styleVariant?: PdfBlockStyleVariant;
  mappedFieldKeys?: string[];
  customText?: string;
}

export interface TemplatePdfMapping {
  id: string;
  sourceKey: string;
  pdfElementId: string;
  label: string;
  isRequiredMapping: boolean;
  formatPattern?: string;
}

export interface TemplateVersionSummary {
  id: string;
  versionNumber: number;
  status: TemplateVersionStatus;
  createdByName: string;
  publishedByName?: string;
  publishedAt?: string;
  createdAt: string;
  changeNote?: string;
}

export interface InvoiceTemplate {
  id: string;
  code: string;
  name: string;
  description: string;
  category: TemplateCategoryCode;
  status: TemplateStatus;
  activeVersionId: string;
  versionNumber: number;
  supportsGst: boolean;
  defaultCurrency: string;
  paperSize: PaperSize;
  orientation: 'portrait' | 'landscape';
  accentColor: string;
  sections: TemplateSectionConfig[];
  fields: TemplateFieldConfig[];
  calculations: TemplateCalculationConfig[];
  pdfBlocks: PdfLayoutBlock[];
  pdfMappings: TemplatePdfMapping[];
  versions: TemplateVersionSummary[];
  updatedAt: string;
  createdByName: string;
}

export interface Customer {
  id: string;
  customerCode: string;
  name: string;
  customerType: 'B2B' | 'B2C' | 'EXPORT' | 'GOVERNMENT';
  email: string;
  mobileNumber: string;
  gstin?: string;
  pan?: string;
  billingAddress: string;
  shippingAddress?: string;
  stateCode: string;
  stateName: string;
  pinCode: string;
  notes?: string;
  isArchived: boolean;
  totalInvoiced: number;
  outstandingBalance: number;
  createdAt: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  hsnSac: string;
  category: string;
  unit: string;
  sellingPrice: number;
  costPrice?: number;
  gstRate: number;
  taxPreference: TaxTreatment;
  defaultDiscountPercent: number;
  isActive: boolean;
  createdAt: string;
}

export interface InvoiceLineItem {
  id: string;
  productId?: string;
  itemName: string;
  description?: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  gstRate: number;
  taxTreatment: TaxTreatment;
  isTaxInclusive: boolean;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  utgstAmount: number;
  lineTotal: number;
  customColumns?: Record<string, unknown>;
}

export interface InvoiceActivityEntry {
  id: string;
  action: string;
  actorName: string;
  timestamp: string;
  details: string;
}

export type TransactionTaxType =
  | 'AUTO'
  | 'INTRA_STATE_CGST_SGST'
  | 'INTRA_STATE_CGST_UTGST'
  | 'INTER_STATE_IGST'
  | 'IGST_SEZ_EXPORT'
  | 'EXEMPT_OR_ZERO';

export interface CustomCustomerInput {
  name: string;
  billingAddress?: string;
  city?: string;
  mobileNumber?: string;
  email?: string;
  gstin?: string;
  stateCode?: string;
  stateName?: string;
  pinCode?: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string | null;
  templateId: string;
  templateName: string;
  templateVersionNumber: number;
  customerId?: string | null;
  customCustomer?: CustomCustomerInput | null;
  customerName: string;
  customerAddress?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerGstin?: string;
  customerStateCode: string;
  customerStateName?: string;
  customerPinCode?: string;
  createdById: string;
  createdByName: string;
  documentStatus: InvoiceDocumentStatus;
  paymentStatus: InvoicePaymentStatus;
  invoiceDate: string;
  dueDate: string;
  placeOfSupplyCode: string;
  taxType?: TransactionTaxType;
  targetInclusiveGrandTotal?: number | null;
  isReverseCharge: boolean;
  currencyCode: string;
  exchangeRate: number;
  invoiceDiscountType: DiscountType;
  invoiceDiscountValue: number;
  additionalCharges: number;
  dynamicFieldValues: Record<string, unknown>;
  items: InvoiceLineItem[];
  breakdown: GstCalculationBreakdown;
  paidAmount: number;
  outstandingAmount: number;
  latestPaymentMethod?: PaymentMethod;
  latestPdfFileId?: string | null;
  pdfStatus?: 'READY' | 'NOT_GENERATED';
  notes?: string;
  termsAndConditions?: string;
  cancelReason?: string;
  finalizedAt?: string;
  issuedAt?: string;
  createdAt: string;
  updatedAt: string;
  activities: InvoiceActivityEntry[];
}

export interface PaymentRecord {
  id: string;
  paymentNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  paymentDate: string;
  amount: number;
  paymentMethod: PaymentMethod;
  transactionReference: string;
  notes?: string;
  recordedByName: string;
  createdAt: string;
}

export interface CreditDebitNote {
  id: string;
  noteNumber: string;
  noteType: 'CREDIT_NOTE' | 'DEBIT_NOTE';
  originalInvoiceId: string;
  originalInvoiceNumber: string;
  customerName: string;
  noteDate: string;
  reason: string;
  subtotalAmount: number;
  taxAmount: number;
  totalAmount: number;
  status: 'ISSUED' | 'CANCELLED';
  createdByName: string;
}

export interface AppNotification {
  id: string;
  eventType: string;
  title: string;
  message: string;
  channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';
  isRead: boolean;
  createdAt: string;
  linkTo?: string;
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  ipAddress: string;
  summary: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  createdAt: string;
}

export interface DashboardMetrics {
  totalInvoices: number;
  totalInvoiceValue: number;
  paidAmount: number;
  outstandingAmount: number;
  overdueCount: number;
  overdueAmount: number;
  draftCount: number;
  publishedTemplatesCount: number;
  totalEmployeesCount: number;
  monthlyTrends: Array<{ month: string; invoiced: number; collected: number; gst: number }>;
  paymentStatusBreakdown: Array<{ name: string; value: number; amount: number }>;
  recentInvoices: InvoiceRecord[];
  recentActivities: AuditLogEntry[];
}
