import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Grid2 as Grid,
  IconButton,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import { CURRENCIES, GST_RATES, INDIAN_STATES } from '@/constants';
import { env } from '@/config/env';
import { customerService } from '@/services/customerService';
import { invoiceService } from '@/services/invoiceService';
import type {
  CompanyProfile,
  Customer,
  CustomCustomerInput,
  DiscountType,
  InvoiceRecord,
  InvoiceTemplate,
  PaymentMethod,
  Product,
  TemplateFieldConfig,
  TransactionTaxType,
} from '@/types';
import { evaluateVisibilityRule } from '@/utils/conditionEvaluator';
import { validateDynamicFormValues } from '@/utils/dynamicZodSchema';
import {
  addDaysDateOnly,
  computeTourOperatorDateBounds,
  formatDdMmYyyy,
  getLocalTodayDateOnly,
  normalizeDateOnly,
  validateTourOperatorBookingDates,
} from '@/utils/dateOnly';
import { formatCurrency } from '@/utils/formatters';
import { calculateInvoicePreview, type LineItemInput } from '@/utils/safeFormulaEvaluator';
import { InvoiceDocumentPreview } from './InvoiceDocumentPreview';

export interface InitialSettlementInput {
  paymentStatus: 'UNPAID' | 'PAID' | 'PARTIALLY_PAID';
  amount: number;
  paymentMethod: PaymentMethod;
  transactionReference?: string;
  paymentDate: string;
  customInvoiceCode?: string;
}

interface DynamicFormRendererProps {
  template: InvoiceTemplate;
  company: CompanyProfile;
  customers: Customer[];
  products: Product[];
  initialInvoice?: InvoiceRecord;
  previewOnly?: boolean;
  canRecordPayment?: boolean;
  canRecordPartialPayment?: boolean;
  canMarkPaid?: boolean;
  canSaveCustomer?: boolean;
  onCustomerCreated?: () => void;
  onSaveDraft: (payload: {
    id?: string;
    templateId: string;
    customerId?: string | null;
    customCustomer?: CustomCustomerInput | null;
    saveAsCustomer?: boolean;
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
    items: LineItemInput[];
    notes?: string;
    termsAndConditions?: string;
  }) => Promise<InvoiceRecord>;
  onFinalize: (invoiceId: string, initialPayment?: InitialSettlementInput, idempotencyKey?: string) => Promise<void>;
  onSaveAndFinalize?: (payload: {
    id?: string;
    templateId: string;
    customerId?: string | null;
    customCustomer?: CustomCustomerInput | null;
    saveAsCustomer?: boolean;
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
    items: LineItemInput[];
    notes?: string;
    termsAndConditions?: string;
    customInvoiceCode?: string;
    idempotencyKey?: string;
    initialPayment?: InitialSettlementInput;
  }) => Promise<InvoiceRecord>;
}

const CUSTOM_CUSTOMER_OPTION = '__CUSTOM__';
const TOUR_FIXED_INVOICE_PREFIX = 'INV-VIS-876';
export const DEFAULT_TOUR_SERVICE_DESCRIPTION =
  'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan';

const createEmptyLineItem = (template?: InvoiceTemplate, defaultInclusive = false): LineItemInput => {
  const repeater = template?.fields.find((f) => f.fieldType === 'repeater');
  const cols = repeater?.repeaterColumns ?? [];
  const colDefault = (key: string) => cols.find((c) => c.key === key)?.defaultValue;
  const isTour = template?.code === 'TOUR_OPERATOR_GST_V1';

  return {
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemName: '',
    description: isTour ? DEFAULT_TOUR_SERVICE_DESCRIPTION : '',
    hsnSac: colDefault('hsnSac') !== undefined ? String(colDefault('hsnSac')) : '',
    quantity: colDefault('quantity') !== undefined ? Number(colDefault('quantity')) || 1 : 1,
    unit: colDefault('unit') !== undefined ? String(colDefault('unit')) : 'NOS',
    unitPrice: colDefault('unitPrice') !== undefined ? Number(colDefault('unitPrice')) || 0 : 0,
    discountType: 'NONE',
    discountValue: 0,
    gstRate: colDefault('gstRate') !== undefined ? Number(colDefault('gstRate')) : 18,
    taxTreatment: 'TAXABLE',
    isTaxInclusive: defaultInclusive,
  };
};

export const DynamicFormRenderer: React.FC<DynamicFormRendererProps> = ({
  template,
  company,
  customers,
  products,
  initialInvoice,
  previewOnly = false,
  canRecordPayment = true,
  canRecordPartialPayment = true,
  canMarkPaid = true,
  canSaveCustomer = true,
  onCustomerCreated,
  onSaveDraft,
  onFinalize,
  onSaveAndFinalize,
}) => {
  const isTourOperator = template.code === 'TOUR_OPERATOR_GST_V1';
  const theme = useTheme();
  const isCompactViewport = useMediaQuery(theme.breakpoints.down('md'));
  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);

  const startsCustom = Boolean(initialInvoice && !initialInvoice.customerId && initialInvoice.customCustomer?.name);
  const [customerId, setCustomerId] = useState(
    startsCustom ? CUSTOM_CUSTOMER_OPTION : initialInvoice?.customerId || customers[0]?.id || ''
  );
  const [customCustomer, setCustomCustomer] = useState<CustomCustomerInput>(() => ({
    name: initialInvoice?.customCustomer?.name || '',
    billingAddress: initialInvoice?.customCustomer?.billingAddress || '',
    mobileNumber: initialInvoice?.customCustomer?.mobileNumber || '',
    email: initialInvoice?.customCustomer?.email || '',
    gstin: initialInvoice?.customCustomer?.gstin || '',
    stateCode: initialInvoice?.customCustomer?.stateCode || '',
    stateName: initialInvoice?.customCustomer?.stateName || '',
    pinCode: initialInvoice?.customCustomer?.pinCode || '',
  }));
  const [savingCustomCust, setSavingCustomCust] = useState(false);
  const [savedCustomNotice, setSavedCustomNotice] = useState<string | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(
    initialInvoice?.invoiceDate || getLocalTodayDateOnly()
  );
  const [dueDate, setDueDate] = useState(
    initialInvoice?.dueDate || addDaysDateOnly(getLocalTodayDateOnly(), 15) || ''
  );
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(
    initialInvoice?.placeOfSupplyCode || customers[0]?.stateCode || company.stateCode
  );
  const [taxType, setTaxType] = useState<TransactionTaxType>(
    initialInvoice?.taxType || (initialInvoice?.dynamicFieldValues?.__taxType as TransactionTaxType | undefined) || 'AUTO'
  );
  const [currencyCode, setCurrencyCode] = useState(
    initialInvoice?.currencyCode || template.defaultCurrency || company.invoiceDefaults.defaultCurrency
  );
  const [isReverseCharge, setIsReverseCharge] = useState(initialInvoice?.isReverseCharge || false);
  const [invoiceDiscountType, setInvoiceDiscountType] = useState<DiscountType>(
    initialInvoice?.invoiceDiscountType || 'NONE'
  );
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState<number>(
    initialInvoice?.invoiceDiscountValue || 0
  );
  const [additionalCharges, setAdditionalCharges] = useState<number>(initialInvoice?.additionalCharges || 0);
  const [notes, setNotes] = useState(initialInvoice?.notes || '');
  const [terms, setTerms] = useState(
    initialInvoice?.termsAndConditions || company.invoiceDefaults.defaultPaymentTerms
  );

  const [dynamicValues, setDynamicValues] = useState<Record<string, unknown>>(() => {
    const defaults: Record<string, unknown> = {};
    for (const f of template.fields) {
      if (f.defaultValue !== undefined) defaults[f.fieldKey] = f.defaultValue;
    }
    const merged = { ...defaults, ...(initialInvoice?.dynamicFieldValues || {}) };
    if (isTourOperator) {
      const pkg = String(merged.package_name ?? '').trim();
      const firstItemName = initialInvoice?.items?.[0]?.itemName?.trim() || '';
      if (!pkg && firstItemName) {
        merged.package_name = firstItemName;
      }
    }
    return merged;
  });

  const [items, setItems] = useState<LineItemInput[]>(() => {
    if (initialInvoice?.items?.length) {
      return initialInvoice.items.map((row, idx) => {
        const normalizedRow = isTourOperator
          ? {
              ...row,
              isTaxInclusive: true,
              discountType: 'NONE' as DiscountType,
              discountValue: 0,
            }
          : row;
        if (isTourOperator && idx === 0 && !normalizedRow.itemName.trim()) {
          const pkg = String(initialInvoice.dynamicFieldValues?.package_name ?? '').trim();
          if (pkg) normalizedRow.itemName = pkg;
        }
        return normalizedRow;
      });
    }
    return [createEmptyLineItem(template, isTourOperator)];
  });
  const [calculationMode, setCalculationMode] = useState<'EXCLUSIVE' | 'INCLUSIVE'>(() =>
    isTourOperator ||
    initialInvoice?.items?.some((i) => i.isTaxInclusive) ||
    initialInvoice?.targetInclusiveGrandTotal != null
      ? 'INCLUSIVE'
      : 'EXCLUSIVE'
  );
  const [invoiceTotalMode, setInvoiceTotalMode] = useState<boolean>(
    initialInvoice?.targetInclusiveGrandTotal != null
  );
  const [inclusiveTotalEntry, setInclusiveTotalEntry] = useState<string>(() => {
    if (initialInvoice?.targetInclusiveGrandTotal != null) {
      return String(initialInvoice.targetInclusiveGrandTotal);
    }
    if (initialInvoice?.items?.some((i) => i.isTaxInclusive)) {
      return String(Number(initialInvoice.breakdown.grandTotal));
    }
    return '';
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formBannerError, setFormBannerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<'DRAFT' | 'FINAL' | null>(null);
  const submittingRef = useRef(false);
  const finalizationKeyRef = useRef<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [serverBreakdown, setServerBreakdown] = useState<InvoiceRecord['breakdown'] | null>(null);
  const [serverCalcError, setServerCalcError] = useState<string | null>(null);

  const savedInitialPay = (initialInvoice?.dynamicFieldValues?._initialPayment as Partial<InitialSettlementInput> | undefined);
  const [settlementStatus, setSettlementStatus] = useState<'UNPAID' | 'PAID' | 'PARTIALLY_PAID'>(
    isTourOperator
      ? 'PAID'
      : savedInitialPay?.paymentStatus ||
          (initialInvoice?.paymentStatus === 'PAID'
            ? 'PAID'
            : initialInvoice?.paymentStatus === 'PARTIALLY_PAID'
            ? 'PARTIALLY_PAID'
            : 'UNPAID')
  );
  const [settlementAmount, setSettlementAmount] = useState<number>(
    savedInitialPay?.amount ?? initialInvoice?.paidAmount ?? 0
  );
  const [settlementMethod, setSettlementMethod] = useState<PaymentMethod>(
    savedInitialPay?.paymentMethod || initialInvoice?.latestPaymentMethod || 'UPI'
  );
  const [settlementReference, setSettlementReference] = useState<string>(
    savedInitialPay?.transactionReference || ''
  );
  const [customInvoiceCode, setCustomInvoiceCode] = useState<string>(() =>
    String(initialInvoice?.dynamicFieldValues?.__customInvoiceCode ?? '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3)
  );

  const isCustomCustomerSelected = customerId === CUSTOM_CUSTOMER_OPTION;
  const selectedCustomer = useMemo<Customer | null>(() => {
    if (isCustomCustomerSelected) {
      const posMeta = INDIAN_STATES.find((s) => s.code === placeOfSupplyCode);
      return {
        id: 'custom-preview',
        customerCode: 'CUSTOM',
        customerType: customCustomer.gstin ? 'B2B' : 'B2C',
        name: customCustomer.name || 'Custom Customer',
        email: customCustomer.email || '',
        mobileNumber: customCustomer.mobileNumber || '',
        gstin: customCustomer.gstin || undefined,
        billingAddress: customCustomer.billingAddress || '',
        stateCode: placeOfSupplyCode || company.stateCode,
        stateName: posMeta?.name || '',
        pinCode: customCustomer.pinCode || '',
        isArchived: false,
        totalInvoiced: 0,
        outstandingBalance: 0,
        createdAt: new Date().toISOString(),
      };
    }
    return customers.find((c) => c.id === customerId) ?? null;
  }, [isCustomCustomerSelected, customCustomer, customers, customerId, placeOfSupplyCode, company.stateCode]);

  const parsedTargetInclusiveTotal =
    calculationMode === 'INCLUSIVE' && invoiceTotalMode && inclusiveTotalEntry.trim() !== ''
      ? Number(inclusiveTotalEntry)
      : null;

  // Customer autofill handler
  const handleCustomerChange = (newId: string) => {
    setCustomerId(newId);
    setSavedCustomNotice(null);
    if (newId === CUSTOM_CUSTOMER_OPTION) {
      setDynamicValues((prev) => ({
        ...prev,
        customer_registration_type: customCustomer.gstin ? 'BUSINESS' : 'INDIVIDUAL',
        buyer_gstin: customCustomer.gstin || '',
        shipping_address: customCustomer.billingAddress || '',
      }));
      return;
    }
    const cust = customers.find((c) => c.id === newId);
    if (cust) {
      setPlaceOfSupplyCode(cust.stateCode);
      setDynamicValues((prev) => ({
        ...prev,
        customer_registration_type: cust.customerType === 'B2C' ? 'INDIVIDUAL' : 'BUSINESS',
        buyer_gstin: cust.gstin || '',
        shipping_address: cust.shippingAddress || cust.billingAddress,
      }));
    }
  };

  const handleSaveCustomAsCustomer = async () => {
    const trimmedName = customCustomer.name.trim();
    if (!trimmedName) {
      setFormBannerError('Enter a Customer Name before saving to Customer Directory.');
      return;
    }
    const existingDup = customers.find(
      (c) =>
        (customCustomer.gstin && c.gstin?.toLowerCase() === customCustomer.gstin.trim().toLowerCase()) ||
        (c.name.toLowerCase() === trimmedName.toLowerCase() &&
          ((customCustomer.mobileNumber && c.mobileNumber === customCustomer.mobileNumber.trim()) ||
            (customCustomer.email && c.email?.toLowerCase() === customCustomer.email.trim().toLowerCase())))
    );
    if (existingDup) {
      setCustomerId(existingDup.id);
      setSavedCustomNotice(`Linked existing customer "${existingDup.name}" (no duplicate created).`);
      return;
    }
    const posMeta = INDIAN_STATES.find((s) => s.code === (placeOfSupplyCode || company.stateCode));
    try {
      setSavingCustomCust(true);
      const created = await customerService.saveCustomer({
        customerCode: `CUST-${String(customers.length + 1).padStart(4, '0')}`,
        customerType: customCustomer.gstin ? 'B2B' : 'B2C',
        name: trimmedName,
        email: customCustomer.email?.trim() || '',
        mobileNumber: customCustomer.mobileNumber?.trim() || '0000000000',
        gstin: customCustomer.gstin?.trim() || undefined,
        billingAddress: customCustomer.billingAddress?.trim() || posMeta?.name || 'India',
        stateCode: placeOfSupplyCode || company.stateCode,
        stateName: posMeta?.name || company.stateName,
        pinCode: customCustomer.pinCode?.trim() || '522002',
        isArchived: false,
      });
      onCustomerCreated?.();
      setCustomerId(created.id);
      setSavedCustomNotice(`Saved "${created.name}" to Customer Directory.`);
    } catch (err) {
      setFormBannerError(err instanceof Error ? err.message : 'Unable to save customer');
    } finally {
      setSavingCustomCust(false);
    }
  };

  // Instant local Decimal preview + debounced authoritative backend calculation sync
  const localCalculation = useMemo(
    () =>
      calculateInvoicePreview({
        companyStateCode: company.stateCode,
        placeOfSupplyCode,
        taxType,
        targetInclusiveGrandTotal:
          parsedTargetInclusiveTotal !== null && !Number.isNaN(parsedTargetInclusiveTotal)
            ? parsedTargetInclusiveTotal
            : null,
        currencyCode,
        isReverseCharge,
        supportsGst: template.supportsGst,
        invoiceDiscountType,
        invoiceDiscountValue,
        additionalCharges,
        roundingMode: company.invoiceDefaults.roundingMode,
        items,
      }),
    [
      company.stateCode,
      company.invoiceDefaults.roundingMode,
      placeOfSupplyCode,
      taxType,
      parsedTargetInclusiveTotal,
      currencyCode,
      isReverseCharge,
      template.supportsGst,
      invoiceDiscountType,
      invoiceDiscountValue,
      additionalCharges,
      items,
    ]
  );

  useEffect(() => {
    setServerBreakdown(null);
    setServerCalcError(null);
    if (env.useMockApi || previewOnly) {
      return;
    }
    const validItems = items.filter((i) => i.quantity > 0 && i.unitPrice >= 0);
    if (validItems.length === 0) return;

    const timer = window.setTimeout(() => {
      invoiceService
        .calculateRemote(template.id, {
          placeOfSupplyCode,
          taxType,
          targetInclusiveGrandTotal:
            parsedTargetInclusiveTotal !== null && !Number.isNaN(parsedTargetInclusiveTotal)
              ? parsedTargetInclusiveTotal
              : null,
          currencyCode,
          isReverseCharge,
          invoiceDiscountType,
          invoiceDiscountValue,
          additionalCharges,
          items: validItems,
        })
        .then((res) => {
          if (res?.breakdown) {
            setServerBreakdown(res.breakdown);
            setServerCalcError(null);
          }
        })
        .catch((err) => {
          setServerBreakdown(null);
          setServerCalcError(err instanceof Error ? err.message : null);
        });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    previewOnly,
    template.id,
    placeOfSupplyCode,
    taxType,
    parsedTargetInclusiveTotal,
    currencyCode,
    isReverseCharge,
    invoiceDiscountType,
    invoiceDiscountValue,
    additionalCharges,
    items,
  ]);

  const calculation = useMemo(
    () => ({
      items: localCalculation.items,
      breakdown: serverBreakdown ?? localCalculation.breakdown,
      validationError: localCalculation.validationError || serverCalcError || undefined,
    }),
    [localCalculation, serverBreakdown, serverCalcError]
  );

  const handleCalculationModeChange = (nextMode: 'EXCLUSIVE' | 'INCLUSIVE') => {
    const resolvedMode = isTourOperator ? 'INCLUSIVE' : nextMode;
    setCalculationMode(resolvedMode);
    if (resolvedMode === 'EXCLUSIVE') {
      setInvoiceTotalMode(false);
    }
    setItems((prev) => prev.map((row) => ({ ...row, isTaxInclusive: resolvedMode === 'INCLUSIVE' })));
  };

  const handleInclusiveTotalEntryChange = (rawVal: string) => {
    setInclusiveTotalEntry(rawVal);
    const num = Number(rawVal);
    if (!invoiceTotalMode && rawVal.trim() !== '' && Number.isFinite(num) && num >= 0 && items.length === 1) {
      setItems((prev) =>
        prev.map((row, idx) =>
          idx === 0
            ? {
                ...row,
                isTaxInclusive: true,
                unitPrice: Math.round((num / (row.quantity > 0 ? row.quantity : 1)) * 100) / 100,
              }
            : row
        )
      );
    }
  };

  const handleBalanceLastRow = () => {
    if (parsedTargetInclusiveTotal === null || Number.isNaN(parsedTargetInclusiveTotal) || items.length === 0) return;
    const otherTotal = calculation.items
      .slice(0, -1)
      .reduce((sum, r) => sum + (Number(r.lineTotal) || 0), 0);
    const remaining = Math.max(0, Math.round((parsedTargetInclusiveTotal - otherTotal) * 100) / 100);
    const lastIdx = items.length - 1;
    const lastQty = items[lastIdx].quantity > 0 ? items[lastIdx].quantity : 1;
    setItems((prev) =>
      prev.map((r, i) =>
        i === lastIdx
          ? { ...r, isTaxInclusive: true, unitPrice: Math.round((remaining / lastQty) * 100) / 100 }
          : r
      )
    );
  };

  const clearPackageNameError = () => {
    if (fieldErrors.package_name) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.package_name;
        return next;
      });
    }
  };

  const tourDateBounds = useMemo(
    () =>
      isTourOperator
        ? computeTourOperatorDateBounds(invoiceDate, dynamicValues.travel_departure_date)
        : null,
    [isTourOperator, invoiceDate, dynamicValues.travel_departure_date]
  );

  const handleInvoiceDateChange = (nextDateRaw: string) => {
    setInvoiceDate(nextDateRaw);
    if (!isTourOperator) return;

    const nextInv = normalizeDateOnly(nextDateRaw);
    if (!nextInv) return;

    const nextDynUpdates: Record<string, unknown> = {};
    const nextErrUpdates: Record<string, string | null> = {};

    const rawDep = dynamicValues.travel_departure_date;
    const hasDep = typeof rawDep === 'string' && rawDep.trim() !== '';
    const normDep = hasDep ? normalizeDateOnly(rawDep) : null;
    let effectiveDep: string | null = normDep;

    if (hasDep && (!normDep || normDep < nextInv)) {
      nextDynUpdates.travel_departure_date = '';
      effectiveDep = null;
      nextErrUpdates.travel_departure_date = `Travel Departure cannot be earlier than Invoice Date (${formatDdMmYyyy(nextInv)}). Please select a valid date.`;
    } else if (!hasDep || (normDep && normDep >= nextInv)) {
      nextErrUpdates.travel_departure_date = null;
    }

    const rawRet = dynamicValues.return_date;
    const hasRet = typeof rawRet === 'string' && rawRet.trim() !== '';
    const normRet = hasRet ? normalizeDateOnly(rawRet) : null;
    if (hasRet && (!normRet || normRet <= nextInv || (effectiveDep && normRet <= effectiveDep))) {
      nextDynUpdates.return_date = '';
      nextErrUpdates.return_date =
        effectiveDep && normRet && normRet <= effectiveDep
          ? `Return Date must be after Travel Departure (${formatDdMmYyyy(effectiveDep)}). Please select a valid date.`
          : `Return Date must be after Invoice Date (${formatDdMmYyyy(nextInv)}). Please select a valid date.`;
    } else if (normRet && normRet > nextInv && (!effectiveDep || normRet > effectiveDep)) {
      nextErrUpdates.return_date = null;
    }

    if (Object.keys(nextDynUpdates).length > 0) {
      setDynamicValues((prev) => ({ ...prev, ...nextDynUpdates }));
    }
    if (Object.keys(nextErrUpdates).length > 0) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        for (const [k, msg] of Object.entries(nextErrUpdates)) {
          if (msg === null) delete next[k];
          else next[k] = msg;
        }
        return next;
      });
    }
  };

  const handleFieldChange = (fieldKey: string, val: unknown) => {
    const nextDynamic = { ...dynamicValues, [fieldKey]: val };
    const extraErrors: Record<string, string | null> = {};

    if (isTourOperator && fieldKey === 'travel_departure_date') {
      const dateErrs = validateTourOperatorBookingDates({
        invoiceDate,
        dynamicValues: nextDynamic,
      });
      extraErrors.travel_departure_date = dateErrs.travel_departure_date ?? null;

      const rawRet = nextDynamic.return_date;
      const hasRet = typeof rawRet === 'string' && rawRet.trim() !== '';
      const normDep = normalizeDateOnly(val);
      const normInv = normalizeDateOnly(invoiceDate);
      const normRet = hasRet ? normalizeDateOnly(rawRet) : null;
      if (hasRet && (!normRet || (normInv && normRet <= normInv) || (normDep && normRet <= normDep))) {
        nextDynamic.return_date = '';
        extraErrors.return_date = normDep
          ? `Return Date must be after Travel Departure (${formatDdMmYyyy(normDep)}). Please select a valid date.`
          : `Return Date must be after Invoice Date (${normInv ? formatDdMmYyyy(normInv) : ''}). Please select a valid date.`;
      } else {
        extraErrors.return_date = dateErrs.return_date ?? null;
      }
    } else if (isTourOperator && fieldKey === 'return_date') {
      const dateErrs = validateTourOperatorBookingDates({
        invoiceDate,
        dynamicValues: nextDynamic,
      });
      extraErrors.return_date = dateErrs.return_date ?? null;
    }

    setDynamicValues(nextDynamic);
    if (isTourOperator && fieldKey === 'package_name') {
      const nextName = String(val ?? '');
      setItems((prev) =>
        prev.map((row, idx) => {
          if (idx !== 0) return row;
          const matchedProd = row.productId ? products.find((p) => p.id === row.productId) : undefined;
          return {
            ...row,
            itemName: nextName,
            productId: matchedProd && matchedProd.name === nextName ? row.productId : undefined,
          };
        })
      );
    }
    if (fieldErrors[fieldKey] || Object.keys(extraErrors).length > 0) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[fieldKey];
        for (const [k, msg] of Object.entries(extraErrors)) {
          if (msg === null) delete next[k];
          else next[k] = msg;
        }
        return next;
      });
    }
  };

  const handleItemNameChange = (rowIndex: number, nextName: string) => {
    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIndex) return row;
        const matchedProd = row.productId ? products.find((p) => p.id === row.productId) : undefined;
        return {
          ...row,
          itemName: nextName,
          productId: matchedProd && matchedProd.name === nextName ? row.productId : undefined,
        };
      })
    );
    if (isTourOperator && rowIndex === 0) {
      setDynamicValues((prev) => (prev.package_name === nextName ? prev : { ...prev, package_name: nextName }));
      clearPackageNameError();
    }
  };

  const handleProductSelect = (rowIndex: number, productId: string) => {
    if (!productId) {
      setItems((prev) =>
        prev.map((row, idx) => (idx === rowIndex ? { ...row, productId: undefined } : row))
      );
      return;
    }
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setItems((prev) =>
      prev.map((row, idx) =>
        idx === rowIndex
          ? {
              ...row,
              productId: prod.id,
              itemName: prod.name,
              description:
                prod.description || (isTourOperator ? row.description || DEFAULT_TOUR_SERVICE_DESCRIPTION : ''),
              hsnSac: prod.hsnSac,
              unit: prod.unit,
              unitPrice: prod.sellingPrice,
              gstRate: prod.gstRate,
              taxTreatment: prod.taxPreference,
              discountType: isTourOperator ? 'NONE' : prod.defaultDiscountPercent > 0 ? 'PERCENT' : 'NONE',
              discountValue: isTourOperator ? 0 : prod.defaultDiscountPercent,
              isTaxInclusive: isTourOperator ? true : row.isTaxInclusive,
            }
          : row
      )
    );
    if (isTourOperator && rowIndex === 0) {
      setDynamicValues((prev) => (prev.package_name === prod.name ? prev : { ...prev, package_name: prod.name }));
      clearPackageNameError();
    }
  };

  const buildPayload = () => ({
    id: initialInvoice?.id,
    templateId: template.id,
    customerId: isCustomCustomerSelected ? null : customerId,
    customCustomer: isCustomCustomerSelected
      ? {
          ...customCustomer,
          stateCode: placeOfSupplyCode,
          stateName: INDIAN_STATES.find((s) => s.code === placeOfSupplyCode)?.name || '',
        }
      : null,
    invoiceDate,
    dueDate,
    placeOfSupplyCode,
    taxType,
    targetInclusiveGrandTotal:
      parsedTargetInclusiveTotal !== null && !Number.isNaN(parsedTargetInclusiveTotal)
        ? parsedTargetInclusiveTotal
        : null,
    isReverseCharge,
    currencyCode,
    exchangeRate: 1,
    invoiceDiscountType,
    invoiceDiscountValue,
    additionalCharges,
    dynamicFieldValues: {
      ...dynamicValues,
      ...(isTourOperator ? { __customInvoiceCode: customInvoiceCode } : {}),
      __taxType: taxType,
      ...(parsedTargetInclusiveTotal !== null && !Number.isNaN(parsedTargetInclusiveTotal)
        ? { __targetInclusiveGrandTotal: parsedTargetInclusiveTotal }
        : { __targetInclusiveGrandTotal: null }),
      _initialPayment: {
        paymentStatus: settlementStatus,
        amount:
          settlementStatus === 'PAID'
            ? Number(calculation.breakdown.grandTotal)
            : settlementStatus === 'PARTIALLY_PAID'
            ? settlementAmount
            : 0,
        paymentMethod: settlementMethod,
        transactionReference: settlementReference,
        paymentDate: invoiceDate,
      },
    },
    items: calculation.items,
    notes,
    termsAndConditions: terms,
  });

  const resolvedGrandTotal = Number(calculation.breakdown.grandTotal) || 0;
  const effectivePaidAmount =
    settlementStatus === 'PAID'
      ? resolvedGrandTotal
      : settlementStatus === 'PARTIALLY_PAID'
      ? Math.max(0, Math.min(resolvedGrandTotal, Number(settlementAmount) || 0))
      : 0;
  const effectiveOutstanding = Math.max(0, resolvedGrandTotal - effectivePaidAmount);

  const isAlreadyIssued = Boolean(
    initialInvoice && initialInvoice.documentStatus !== 'DRAFT'
  );

  const handleAction = async (mode: 'DRAFT' | 'FINAL') => {
    if (submittingRef.current) return;
    if (mode === 'FINAL' && isAlreadyIssued) {
      setFormBannerError('This invoice has already been finalized and issued.');
      return;
    }

    setFormBannerError(null);
    if (!customerId) {
      setFormBannerError('Please select a customer or "+ Enter Custom Name".');
      return;
    }
    if (isCustomCustomerSelected && !customCustomer.name.trim()) {
      setFormBannerError('Please enter the Custom Customer Name.');
      return;
    }
    if (calculation.validationError) {
      setFormBannerError(calculation.validationError);
      return;
    }
    const dynErrors = validateDynamicFormValues(template.fields, dynamicValues, mode);
    const tourDateErrors = isTourOperator
      ? validateTourOperatorBookingDates({ invoiceDate, dynamicValues })
      : {};
    const combinedErrors = { ...dynErrors, ...tourDateErrors };
    setFieldErrors(combinedErrors);
    if (Object.keys(combinedErrors).length > 0) {
      setFormBannerError('Please fix the highlighted validation errors before continuing.');
      return;
    }
    if (mode === 'FINAL' && isTourOperator && !/^[A-Z0-9]{3}$/.test(customInvoiceCode)) {
      setFieldErrors((prev) => ({
        ...prev,
        __customInvoiceCode: 'Enter exactly 3 uppercase letters or digits (A–Z, 0–9).',
      }));
      setFormBannerError(
        'Custom Invoice Code (3 Characters) must be exactly 3 characters (A–Z, 0–9) before finalizing.'
      );
      return;
    }
    if (mode === 'FINAL' && items.some((i) => !i.itemName.trim() || i.quantity <= 0)) {
      setFormBannerError('Every invoice line item must have a description and quantity greater than 0.');
      return;
    }
    if (
      mode === 'FINAL' &&
      settlementStatus === 'PARTIALLY_PAID' &&
      (effectivePaidAmount <= 0 || effectivePaidAmount >= resolvedGrandTotal)
    ) {
      setFormBannerError('Partial payment amount must be greater than 0 and less than Grand Total.');
      return;
    }
    if (mode === 'FINAL' && settlementStatus === 'PAID' && (!canRecordPayment || !canMarkPaid)) {
      setFormBannerError('You do not have permission to mark invoices as Paid.');
      return;
    }
    if (mode === 'FINAL' && settlementStatus === 'PAID' && resolvedGrandTotal <= 0) {
      setFormBannerError('Invoice Grand Total must be greater than 0 before marking Paid.');
      return;
    }
    if (
      mode === 'FINAL' &&
      settlementStatus === 'PAID' &&
      effectivePaidAmount < resolvedGrandTotal - 0.01
    ) {
      setFormBannerError('Full invoice amount must be recorded as received before marking Paid.');
      return;
    }
    if (
      mode === 'FINAL' &&
      settlementStatus === 'PARTIALLY_PAID' &&
      (!canRecordPayment || !canRecordPartialPayment)
    ) {
      setFormBannerError('You do not have permission to record partial payments.');
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    setSubmittingMode(mode);

    let keepLockedAfterSuccess = false;
    try {
      const payload = buildPayload();
      if (mode === 'DRAFT') {
        await onSaveDraft(payload);
        return;
      }

      if (!finalizationKeyRef.current) {
        finalizationKeyRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? `fin-${crypto.randomUUID()}`
            : `fin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      const idempotencyKey = finalizationKeyRef.current;

      const initialPayment: InitialSettlementInput = {
        paymentStatus: canRecordPayment ? settlementStatus : 'UNPAID',
        amount: canRecordPayment ? effectivePaidAmount : 0,
        paymentMethod: settlementMethod,
        transactionReference: settlementReference.trim() || undefined,
        paymentDate: invoiceDate,
        ...(isTourOperator ? { customInvoiceCode } : {}),
      };

      if (onSaveAndFinalize) {
        await onSaveAndFinalize({
          ...payload,
          ...(isTourOperator ? { customInvoiceCode } : {}),
          idempotencyKey,
          initialPayment,
        });
      } else {
        const saved = await onSaveDraft(payload);
        await onFinalize(saved.id, initialPayment, idempotencyKey);
      }
      keepLockedAfterSuccess = true;
      finalizationKeyRef.current = null;
    } catch (err) {
      setFormBannerError(err instanceof Error ? err.message : 'Operation failed');
    } finally {
      if (!keepLockedAfterSuccess) {
        submittingRef.current = false;
        setSaving(false);
        setSubmittingMode(null);
      }
    }
  };

  const renderDynamicField = (field: TemplateFieldConfig) => {
    if (field.fieldType === 'hidden') return null;
    if (!evaluateVisibilityRule(field.visibilityRule, dynamicValues)) return null;

    const val = dynamicValues[field.fieldKey];
    const err = fieldErrors[field.fieldKey];
    const isReq =
      field.isRequired || (field.requiredRule ? evaluateVisibilityRule(field.requiredRule, dynamicValues) : false);

    if (field.fieldType === 'calculated') {
      const calcVal =
        (calculation.breakdown as unknown as Record<string, string>)[field.fieldKey] ?? '0.00';
      return (
        <TextField
          fullWidth
          size="small"
          label={field.label}
          value={calcVal}
          InputProps={{ readOnly: true }}
          helperText="Calculated automatically"
        />
      );
    }

    if (field.fieldType === 'checkbox') {
      return (
        <FormControlLabel
          control={
            <Checkbox
              checked={Boolean(val)}
              disabled={field.isReadOnly || previewOnly}
              onChange={(e) => handleFieldChange(field.fieldKey, e.target.checked)}
            />
          }
          label={field.label}
        />
      );
    }

    if (field.fieldType === 'radio') {
      return (
        <FormControl error={Boolean(err)} required={isReq}>
          <FormLabel>{field.label}</FormLabel>
          <RadioGroup
            row
            value={String(val ?? '')}
            onChange={(e) => handleFieldChange(field.fieldKey, e.target.value)}
          >
            {(field.options || []).map((opt) => (
              <FormControlLabel key={opt.value} value={opt.value} control={<Radio size="small" />} label={opt.label} />
            ))}
          </RadioGroup>
          {err && <FormHelperText>{err}</FormHelperText>}
        </FormControl>
      );
    }

    if (field.fieldType === 'dropdown') {
      return (
        <TextField
          select
          fullWidth
          size="small"
          label={field.label}
          required={isReq}
          disabled={field.isReadOnly || previewOnly}
          value={String(val ?? '')}
          error={Boolean(err)}
          helperText={err || field.description}
          onChange={(e) => handleFieldChange(field.fieldKey, e.target.value)}
        >
          {(field.options || []).map((opt) => (
            <MenuItem key={opt.value} value={opt.value}>
              {opt.label}
            </MenuItem>
          ))}
        </TextField>
      );
    }

    if (field.fieldType === 'customer_selector') {
      return (
        <TextField
          select
          fullWidth
          size="small"
          label={field.label}
          required={isReq}
          value={String(val ?? customerId)}
          onChange={(e) => {
            handleFieldChange(field.fieldKey, e.target.value);
            handleCustomerChange(e.target.value);
          }}
        >
          {customers.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.name}
            </MenuItem>
          ))}
        </TextField>
      );
    }

    if (field.fieldType === 'product_selector') {
      return (
        <TextField
          select
          fullWidth
          size="small"
          label={field.label}
          value={String(val ?? '')}
          onChange={(e) => handleFieldChange(field.fieldKey, e.target.value)}
        >
          {products.map((p) => (
            <MenuItem key={p.id} value={p.id}>
              {p.name} ({p.sku})
            </MenuItem>
          ))}
        </TextField>
      );
    }

    if (field.fieldType === 'file' || field.fieldType === 'image') {
      return (
        <Box>
          <Button variant="outlined" component="label" size="small" disabled={previewOnly}>
            Upload {field.label}
            <input
              hidden
              type="file"
              accept={field.fieldType === 'image' ? 'image/png,image/jpeg' : '.pdf,.png,.jpg,.jpeg,.csv'}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const uploaded = await invoiceService.uploadPrivateFile(file, 'INVOICE', 'ATTACHMENT');
                  handleFieldChange(field.fieldKey, uploaded.originalName);
                } catch (err) {
                  setFormBannerError(err instanceof Error ? err.message : 'File upload failed');
                }
              }}
            />
          </Button>
          {Boolean(val) && (
            <Typography variant="caption" display="block" color="text.secondary" mt={0.5}>
              Uploaded: {String(val)}
            </Typography>
          )}
        </Box>
      );
    }

    const inputType =
      field.fieldType === 'number'
        ? 'number'
        : field.fieldType === 'date'
        ? 'date'
        : field.fieldType === 'email'
        ? 'email'
        : 'text';

    const inputMinDate =
      field.fieldType === 'date' && isTourOperator
        ? field.fieldKey === 'return_date'
          ? tourDateBounds?.minReturnDate || undefined
          : field.fieldKey === 'travel_departure_date'
          ? tourDateBounds?.minDepartureDate || undefined
          : undefined
        : undefined;

    return (
      <TextField
        fullWidth
        size="small"
        type={inputType}
        label={field.label}
        placeholder={field.placeholder}
        required={isReq}
        multiline={field.fieldType === 'textarea' || field.fieldType === 'address'}
        rows={field.fieldType === 'textarea' || field.fieldType === 'address' ? 2 : undefined}
        InputLabelProps={field.fieldType === 'date' ? { shrink: true } : undefined}
        InputProps={{ readOnly: field.isReadOnly || previewOnly }}
        inputProps={inputMinDate ? { min: inputMinDate } : undefined}
        value={val === undefined || val === null ? '' : String(val)}
        error={Boolean(err)}
        helperText={err || field.description}
        onChange={(e) => {
          const raw = e.target.value;
          handleFieldChange(
            field.fieldKey,
            field.fieldType === 'gstin' || field.fieldType === 'pan' ? raw.toUpperCase() : raw
          );
        }}
      />
    );
  };

  const sortedSections = [...template.sections].sort((a, b) => a.displayOrder - b.displayOrder);

  return (
    <Box>
      {formBannerError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setFormBannerError(null)}>
          {formBannerError}
        </Alert>
      )}

      <Grid container spacing={3} alignItems="flex-start">
        <Grid size={{ xs: 12, lg: 8 }}>
          <Stack spacing={2.5}>
            {/* Core Header Metadata & Autofill */}
            <Card>
              <CardContent>
                <Typography variant="subtitle1" fontWeight={700} mb={2}>
                  Invoice Header & Customer Autofill ({template.name} v{template.versionNumber})
                </Typography>
                <Grid container spacing={2}>
                  {isTourOperator && (
                    <>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Fixed Invoice Prefix"
                          value={TOUR_FIXED_INVOICE_PREFIX}
                          InputProps={{ readOnly: true }}
                          helperText="Fixed prefix (cannot be edited)"
                          sx={{
                            '& .MuiInputBase-input': { fontWeight: 700, color: 'text.primary' },
                          }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <TextField
                          fullWidth
                          required
                          size="small"
                          label="Custom Invoice Code (3 Characters)"
                          placeholder="e.g., ABC"
                          disabled={previewOnly || Boolean(initialInvoice?.invoiceNumber)}
                          value={customInvoiceCode}
                          error={Boolean(fieldErrors.__customInvoiceCode)}
                          helperText={
                            fieldErrors.__customInvoiceCode ||
                            'Enter 3 letters/digits (A–Z, 0–9)'
                          }
                          inputProps={{
                            maxLength: 3,
                            style: {
                              textTransform: 'uppercase',
                              letterSpacing: '0.08em',
                              fontWeight: 700,
                            },
                          }}
                          onChange={(e) => {
                            const cleaned = e.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9]/g, '')
                              .slice(0, 3);
                            setCustomInvoiceCode(cleaned);
                            if (fieldErrors.__customInvoiceCode) {
                              setFieldErrors((prev) => {
                                const next = { ...prev };
                                delete next.__customInvoiceCode;
                                return next;
                              });
                            }
                          }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Box
                          sx={{
                            px: 1.5,
                            py: 0.75,
                            borderRadius: 1,
                            border: '1px solid',
                            borderColor: 'divider',
                            bgcolor: (t) =>
                              t.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                          }}
                        >
                          <Typography variant="caption" color="text.secondary" display="block">
                            Generated Invoice Number
                          </Typography>
                          <Typography variant="subtitle2" fontWeight={800} color="primary">
                            {initialInvoice?.invoiceNumber ||
                              `${TOUR_FIXED_INVOICE_PREFIX}${customInvoiceCode || '___'}`}
                          </Typography>
                        </Box>
                      </Grid>
                    </>
                  )}
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Customer"
                      required
                      disabled={previewOnly}
                      value={customerId}
                      onChange={(e) => handleCustomerChange(e.target.value)}
                    >
                      {customers
                        .filter((c) => !c.isArchived)
                        .map((c) => (
                          <MenuItem key={c.id} value={c.id}>
                            {c.name} {c.gstin ? `(${c.gstin})` : ''}
                          </MenuItem>
                        ))}
                      <Divider />
                      <MenuItem value={CUSTOM_CUSTOMER_OPTION} sx={{ fontWeight: 700, color: 'primary.main' }}>
                        + Enter Custom Name
                      </MenuItem>
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Place of Supply (State)"
                      disabled={previewOnly}
                      value={placeOfSupplyCode}
                      onChange={(e) => setPlaceOfSupplyCode(e.target.value)}
                    >
                      {INDIAN_STATES.map((s) => (
                        <MenuItem key={s.code} value={s.code}>
                          {s.code} — {s.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>
                  {isCustomCustomerSelected && (
                    <Grid size={{ xs: 12 }}>
                      <Box
                        sx={{
                          p: 2,
                          borderRadius: 1.5,
                          border: '1px dashed',
                          borderColor: 'primary.main',
                          bgcolor: (t) =>
                            t.palette.mode === 'dark' ? 'rgba(56, 189, 248, 0.06)' : '#F8FAFC',
                        }}
                      >
                        <Stack
                          direction={{ xs: 'column', sm: 'row' }}
                          justifyContent="space-between"
                          alignItems={{ sm: 'center' }}
                          spacing={1}
                          mb={1.5}
                        >
                          <Typography variant="subtitle2" fontWeight={700}>
                            Custom / Walk-in Customer Details (Saved on Invoice)
                          </Typography>
                          {!previewOnly && canSaveCustomer && (
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<PersonAddAlt1OutlinedIcon />}
                              disabled={savingCustomCust || !customCustomer.name.trim()}
                              onClick={handleSaveCustomAsCustomer}
                            >
                              {savingCustomCust ? 'Saving...' : 'Save as Customer'}
                            </Button>
                          )}
                        </Stack>
                        <Grid container spacing={1.5}>
                          <Grid size={{ xs: 12, sm: 6 }}>
                            <TextField
                              fullWidth
                              required
                              size="small"
                              label="Customer Name"
                              disabled={previewOnly}
                              value={customCustomer.name}
                              onChange={(e) =>
                                setCustomCustomer((p) => ({ ...p, name: e.target.value }))
                              }
                            />
                          </Grid>
                          <Grid size={{ xs: 12, sm: 3 }}>
                            <TextField
                              fullWidth
                              size="small"
                              label="Phone Number (Optional)"
                              disabled={previewOnly}
                              value={customCustomer.mobileNumber || ''}
                              onChange={(e) =>
                                setCustomCustomer((p) => ({ ...p, mobileNumber: e.target.value }))
                              }
                            />
                          </Grid>
                          <Grid size={{ xs: 12, sm: 3 }}>
                            <TextField
                              fullWidth
                              size="small"
                              type="email"
                              label="Email (Optional)"
                              disabled={previewOnly}
                              value={customCustomer.email || ''}
                              onChange={(e) =>
                                setCustomCustomer((p) => ({ ...p, email: e.target.value }))
                              }
                            />
                          </Grid>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <TextField
                              fullWidth
                              size="small"
                              label="GSTIN (Optional)"
                              disabled={previewOnly}
                              value={customCustomer.gstin || ''}
                              onChange={(e) => {
                                const val = e.target.value.toUpperCase();
                                setCustomCustomer((p) => ({ ...p, gstin: val }));
                                handleFieldChange('buyer_gstin', val);
                              }}
                            />
                          </Grid>
                          <Grid size={{ xs: 12, sm: 8 }}>
                            <TextField
                              fullWidth
                              size="small"
                              label="Address (Optional)"
                              disabled={previewOnly}
                              value={customCustomer.billingAddress || ''}
                              onChange={(e) =>
                                setCustomCustomer((p) => ({ ...p, billingAddress: e.target.value }))
                              }
                            />
                          </Grid>
                        </Grid>
                      </Box>
                    </Grid>
                  )}
                  {savedCustomNotice && (
                    <Grid size={{ xs: 12 }}>
                      <Alert severity="success" onClose={() => setSavedCustomNotice(null)}>
                        {savedCustomNotice}
                      </Alert>
                    </Grid>
                  )}
                  <Grid size={{ xs: 6, sm: 4 }}>
                    <TextField
                      fullWidth
                      size="small"
                      type="date"
                      label="Invoice Date"
                      InputLabelProps={{ shrink: true }}
                      value={invoiceDate}
                      onChange={(e) => handleInvoiceDateChange(e.target.value)}
                    />
                  </Grid>
                  <Grid size={{ xs: 6, sm: 4 }}>
                    <TextField
                      fullWidth
                      size="small"
                      type="date"
                      label="Due Date"
                      InputLabelProps={{ shrink: true }}
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Currency"
                      value={currencyCode}
                      onChange={(e) => setCurrencyCode(e.target.value)}
                    >
                      {CURRENCIES.map((c) => (
                        <MenuItem key={c.code} value={c.code}>
                          {c.label}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>
                  {template.supportsGst && (
                    <>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          select
                          fullWidth
                          size="small"
                          label="GST Tax Type"
                          disabled={previewOnly}
                          value={taxType}
                          onChange={(e) => setTaxType(e.target.value as TransactionTaxType)}
                        >
                          <MenuItem value="AUTO">Auto (Detect from Company State &amp; Place of Supply)</MenuItem>
                          <MenuItem value="INTRA_STATE_CGST_SGST">Intra-State (CGST + SGST)</MenuItem>
                          <MenuItem value="INTRA_STATE_CGST_UTGST">Intra-State Union Territory (CGST + UTGST)</MenuItem>
                          <MenuItem value="INTER_STATE_IGST">Inter-State (IGST)</MenuItem>
                          <MenuItem value="IGST_SEZ_EXPORT">SEZ / Export Supply (IGST)</MenuItem>
                          <MenuItem value="EXEMPT_OR_ZERO">Exempt / Zero-Rated (No GST)</MenuItem>
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }} sx={{ display: 'flex', alignItems: 'center' }}>
                        <FormControlLabel
                          control={
                            <Checkbox
                              checked={isReverseCharge}
                              onChange={(e) => setIsReverseCharge(e.target.checked)}
                            />
                          }
                          label="Reverse Charge Mechanism (RCM)"
                        />
                      </Grid>
                    </>
                  )}
                  {calculation.validationError && (
                    <Grid size={{ xs: 12 }}>
                      <Alert severity="error">{calculation.validationError}</Alert>
                    </Grid>
                  )}
                </Grid>
              </CardContent>
            </Card>

            {/* Template-Driven Dynamic Sections */}
            {sortedSections.map((sec) => {
              if (!evaluateVisibilityRule(sec.visibilityRule, dynamicValues)) return null;
              const secFields = template.fields
                .filter((f) => f.sectionId === sec.id)
                .sort((a, b) => a.displayOrder - b.displayOrder);

              if (sec.sectionType === 'REPEATER') {
                return (
                  <Card key={sec.id}>
                    <CardContent>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                        <Typography variant="subtitle1" fontWeight={700}>
                          {sec.title}
                        </Typography>
                        {!previewOnly && (
                          <Button
                            size="small"
                            startIcon={<AddIcon />}
                            variant="outlined"
                            onClick={() =>
                              setItems((prev) => [
                                ...prev,
                                createEmptyLineItem(template, calculationMode === 'INCLUSIVE'),
                              ])
                            }
                          >
                            Add Row
                          </Button>
                        )}
                      </Stack>
                      {template.supportsGst && (
                        <Box
                          sx={{
                            mb: 2,
                            p: 1.5,
                            borderRadius: 1.5,
                            bgcolor: (t) =>
                              t.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                            border: '1px solid',
                            borderColor: 'divider',
                          }}
                        >
                          <Grid container spacing={2} alignItems="center">
                            <Grid size={{ xs: 12, sm: calculationMode === 'INCLUSIVE' ? 4 : 12 }}>
                              <TextField
                                select
                                fullWidth
                                size="small"
                                label="Calculation Mode"
                                disabled={previewOnly}
                                value={calculationMode}
                                onChange={(e) =>
                                  handleCalculationModeChange(e.target.value as 'EXCLUSIVE' | 'INCLUSIVE')
                                }
                              >
                                {!isTourOperator && (
                                  <MenuItem value="EXCLUSIVE">GST Exclusive (Add GST on Rate)</MenuItem>
                                )}
                                <MenuItem value="INCLUSIVE">GST Inclusive (Extract GST from Final Amount)</MenuItem>
                              </TextField>
                            </Grid>
                            {calculationMode === 'INCLUSIVE' && (
                              <>
                                <Grid size={{ xs: 12, sm: 4 }}>
                                  <TextField
                                    fullWidth
                                    size="small"
                                    type="number"
                                    label={`Enter Total Amount (Including GST) (${currencyCode})`}
                                    disabled={previewOnly}
                                    inputProps={{ min: 0, step: 'any' }}
                                    value={inclusiveTotalEntry}
                                    onChange={(e) => handleInclusiveTotalEntryChange(e.target.value)}
                                    helperText={
                                      invoiceTotalMode
                                        ? 'Grand Total locked — allocate amounts across rows below'
                                        : 'Auto-extracts Taxable Subtotal and GST'
                                    }
                                  />
                                </Grid>
                                <Grid size={{ xs: 12, sm: 4 }}>
                                  <Stack spacing={0.5}>
                                    <FormControlLabel
                                      control={
                                        <Checkbox
                                          size="small"
                                          checked={invoiceTotalMode}
                                          disabled={previewOnly}
                                          onChange={(e) => setInvoiceTotalMode(e.target.checked)}
                                        />
                                      }
                                      label={
                                        <Typography variant="caption">
                                          Lock Grand Total (Allocate Across Rows)
                                        </Typography>
                                      }
                                    />
                                    {invoiceTotalMode && parsedTargetInclusiveTotal !== null && items.length > 0 && (
                                      <Button
                                        size="small"
                                        variant="text"
                                        onClick={handleBalanceLastRow}
                                        sx={{ alignSelf: 'flex-start', p: 0 }}
                                      >
                                        Auto-balance last row to match ₹{parsedTargetInclusiveTotal.toFixed(2)}
                                      </Button>
                                    )}
                                  </Stack>
                                </Grid>
                              </>
                            )}
                          </Grid>
                        </Box>
                      )}
                      {isTourOperator ? (
                        isCompactViewport ? (
                          <Stack spacing={1.5}>
                            {items.map((row, idx) => {
                              const calcRow = calculation.items[idx];
                              const matchedProduct = activeProducts.find((p) => p.id === row.productId) ?? null;
                              return (
                                <Box
                                  key={row.id}
                                  sx={{
                                    p: 1.5,
                                    borderRadius: 1.5,
                                    border: '1px solid',
                                    borderColor: 'divider',
                                    bgcolor: (t) =>
                                      t.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : '#FAFBFC',
                                  }}
                                >
                                  <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                                    <Typography variant="caption" fontWeight={700} color="text.secondary">
                                      Service Row #{idx + 1}
                                    </Typography>
                                    <IconButton
                                      size="small"
                                      color="error"
                                      disabled={items.length <= 1 || previewOnly}
                                      onClick={() => {
                                        const nextItems = items.filter((_, i) => i !== idx);
                                        setItems(nextItems);
                                        if (idx === 0 && nextItems[0]) {
                                          setDynamicValues((prev) => ({
                                            ...prev,
                                            package_name: nextItems[0].itemName,
                                          }));
                                        }
                                      }}
                                      aria-label="Remove item row"
                                    >
                                      <DeleteOutlineIcon fontSize="small" />
                                    </IconButton>
                                  </Stack>
                                  <Grid container spacing={1.25}>
                                    <Grid size={{ xs: 12 }}>
                                      <Autocomplete
                                        freeSolo
                                        forcePopupIcon
                                        size="small"
                                        fullWidth
                                        disabled={previewOnly}
                                        options={activeProducts}
                                        getOptionLabel={(opt) => (typeof opt === 'string' ? opt : opt.name)}
                                        isOptionEqualToValue={(opt, val) =>
                                          typeof val === 'string' ? opt.name === val : opt.id === val.id
                                        }
                                        value={matchedProduct ?? row.itemName}
                                        inputValue={row.itemName}
                                        onChange={(_e, newVal) => {
                                          if (typeof newVal === 'string') {
                                            handleItemNameChange(idx, newVal);
                                          } else if (newVal) {
                                            handleProductSelect(idx, newVal.id);
                                          } else {
                                            handleItemNameChange(idx, '');
                                          }
                                        }}
                                        onInputChange={(_e, newInputValue, reason) => {
                                          if (reason === 'input' || reason === 'clear') {
                                            handleItemNameChange(idx, newInputValue);
                                          }
                                        }}
                                        renderOption={(props, option) => (
                                          <li {...props} key={option.id}>
                                            {option.name}
                                          </li>
                                        )}
                                        renderInput={(params) => (
                                          <TextField
                                            {...params}
                                            label="Product / Service"
                                            multiline
                                            minRows={1}
                                            maxRows={4}
                                            placeholder="Item name"
                                          />
                                        )}
                                      />
                                    </Grid>
                                    <Grid size={{ xs: 12 }}>
                                      <TextField
                                        size="small"
                                        fullWidth
                                        multiline
                                        minRows={1}
                                        maxRows={4}
                                        label="Description"
                                        disabled={previewOnly}
                                        placeholder="Detailed description / itinerary (optional)"
                                        value={row.description || ''}
                                        onChange={(e) =>
                                          setItems((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? { ...r, description: e.target.value } : r
                                            )
                                          )
                                        }
                                      />
                                    </Grid>
                                    <Grid size={{ xs: 6 }}>
                                      <TextField
                                        size="small"
                                        fullWidth
                                        label="HSN/SAC"
                                        disabled={previewOnly}
                                        value={row.hsnSac}
                                        onChange={(e) =>
                                          setItems((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? { ...r, hsnSac: e.target.value } : r
                                            )
                                          )
                                        }
                                      />
                                    </Grid>
                                    <Grid size={{ xs: 6 }}>
                                      <TextField
                                        size="small"
                                        fullWidth
                                        type="number"
                                        label="Qty"
                                        disabled={previewOnly}
                                        inputProps={{ min: 0.01, step: 'any' }}
                                        value={row.quantity}
                                        onChange={(e) =>
                                          setItems((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? { ...r, quantity: Number(e.target.value) || 0 } : r
                                            )
                                          )
                                        }
                                      />
                                    </Grid>
                                    <Grid size={{ xs: 6 }}>
                                      <TextField
                                        size="small"
                                        fullWidth
                                        type="number"
                                        label="Amount (Incl. GST)"
                                        disabled={previewOnly}
                                        inputProps={{ min: 0, step: 'any' }}
                                        value={row.unitPrice}
                                        onChange={(e) =>
                                          setItems((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? { ...r, unitPrice: Number(e.target.value) || 0 } : r
                                            )
                                          )
                                        }
                                      />
                                    </Grid>
                                    <Grid size={{ xs: 6 }}>
                                      <TextField
                                        select
                                        size="small"
                                        fullWidth
                                        label="GST %"
                                        disabled={previewOnly}
                                        value={row.gstRate}
                                        onChange={(e) =>
                                          setItems((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? { ...r, gstRate: Number(e.target.value) } : r
                                            )
                                          )
                                        }
                                      >
                                        {GST_RATES.map((rate) => (
                                          <MenuItem key={rate} value={rate}>
                                            {rate}%
                                          </MenuItem>
                                        ))}
                                      </TextField>
                                    </Grid>
                                    <Grid size={{ xs: 12 }}>
                                      <Stack direction="row" justifyContent="space-between" alignItems="center" pt={0.5}>
                                        <Typography variant="caption" color="text.secondary">
                                          Taxable: {formatCurrency(calcRow?.taxableAmount ?? 0, currencyCode)} (GST Incl.)
                                        </Typography>
                                        <Typography variant="subtitle2" fontWeight={700}>
                                          Line Total: {formatCurrency(calcRow?.lineTotal ?? 0, currencyCode)}
                                        </Typography>
                                      </Stack>
                                    </Grid>
                                  </Grid>
                                </Box>
                              );
                            })}
                          </Stack>
                        ) : (
                          <TableContainer sx={{ overflowX: 'visible' }}>
                            <Table
                              size="small"
                              sx={{
                                width: '100%',
                                tableLayout: 'fixed',
                                '& th, & td': {
                                  px: 0.6,
                                  py: 1,
                                  verticalAlign: 'top',
                                },
                                '& th:first-of-type, & td:first-of-type': { pl: 0 },
                                '& th:last-of-type, & td:last-of-type': { pr: 0 },
                              }}
                            >
                              <TableHead>
                                <TableRow>
                                  <TableCell sx={{ width: '25%' }}>Product / Service</TableCell>
                                  <TableCell sx={{ width: '21%' }}>Description</TableCell>
                                  <TableCell sx={{ width: '11%' }}>HSN/SAC</TableCell>
                                  <TableCell sx={{ width: '8%' }}>Qty</TableCell>
                                  <TableCell sx={{ width: '14%' }}>Amount (Incl. GST)</TableCell>
                                  {template.supportsGst && <TableCell sx={{ width: '9%' }}>GST %</TableCell>}
                                  <TableCell align="right" sx={{ width: '12%' }}>
                                    Line Total
                                  </TableCell>
                                  <TableCell sx={{ width: 34 }} />
                                </TableRow>
                              </TableHead>
                              <TableBody>
                                {items.map((row, idx) => {
                                  const calcRow = calculation.items[idx];
                                  const matchedProduct =
                                    activeProducts.find((p) => p.id === row.productId) ?? null;
                                  return (
                                    <TableRow key={row.id}>
                                      <TableCell>
                                        <Autocomplete
                                          freeSolo
                                          forcePopupIcon
                                          size="small"
                                          fullWidth
                                          disabled={previewOnly}
                                          options={activeProducts}
                                          getOptionLabel={(opt) => (typeof opt === 'string' ? opt : opt.name)}
                                          isOptionEqualToValue={(opt, val) =>
                                            typeof val === 'string' ? opt.name === val : opt.id === val.id
                                          }
                                          value={matchedProduct ?? row.itemName}
                                          inputValue={row.itemName}
                                          onChange={(_e, newVal) => {
                                            if (typeof newVal === 'string') {
                                              handleItemNameChange(idx, newVal);
                                            } else if (newVal) {
                                              handleProductSelect(idx, newVal.id);
                                            } else {
                                              handleItemNameChange(idx, '');
                                            }
                                          }}
                                          onInputChange={(_e, newInputValue, reason) => {
                                            if (reason === 'input' || reason === 'clear') {
                                              handleItemNameChange(idx, newInputValue);
                                            }
                                          }}
                                          renderOption={(props, option) => (
                                            <li {...props} key={option.id}>
                                              {option.name}
                                            </li>
                                          )}
                                          renderInput={(params) => (
                                            <TextField
                                              {...params}
                                              multiline
                                              minRows={1}
                                              maxRows={4}
                                              placeholder="Item name"
                                              sx={{
                                                '& .MuiOutlinedInput-root': {
                                                  py: '4px',
                                                  pl: '8px',
                                                  pr: '26px',
                                                },
                                                '& .MuiInputBase-input': {
                                                  fontSize: '0.82rem',
                                                  lineHeight: 1.35,
                                                  whiteSpace: 'pre-wrap',
                                                  wordBreak: 'break-word',
                                                },
                                              }}
                                            />
                                          )}
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <TextField
                                          size="small"
                                          fullWidth
                                          multiline
                                          minRows={1}
                                          maxRows={4}
                                          disabled={previewOnly}
                                          placeholder="Detailed description / itinerary (optional)"
                                          value={row.description || ''}
                                          onChange={(e) =>
                                            setItems((prev) =>
                                              prev.map((r, i) =>
                                                i === idx ? { ...r, description: e.target.value } : r
                                              )
                                            )
                                          }
                                          sx={{
                                            '& .MuiOutlinedInput-root': { py: '4px', px: '8px' },
                                            '& .MuiInputBase-input': {
                                              fontSize: '0.82rem',
                                              lineHeight: 1.35,
                                              whiteSpace: 'pre-wrap',
                                              wordBreak: 'break-word',
                                            },
                                          }}
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <TextField
                                          size="small"
                                          fullWidth
                                          disabled={previewOnly}
                                          value={row.hsnSac}
                                          onChange={(e) =>
                                            setItems((prev) =>
                                              prev.map((r, i) =>
                                                i === idx ? { ...r, hsnSac: e.target.value } : r
                                              )
                                            )
                                          }
                                          sx={{ '& .MuiInputBase-input': { px: 0.75, fontSize: '0.82rem' } }}
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <TextField
                                          size="small"
                                          fullWidth
                                          type="number"
                                          disabled={previewOnly}
                                          inputProps={{ min: 0.01, step: 'any' }}
                                          value={row.quantity}
                                          onChange={(e) =>
                                            setItems((prev) =>
                                              prev.map((r, i) =>
                                                i === idx
                                                  ? { ...r, quantity: Number(e.target.value) || 0 }
                                                  : r
                                              )
                                            )
                                          }
                                          sx={{ '& .MuiInputBase-input': { px: 0.75, fontSize: '0.82rem' } }}
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <TextField
                                          size="small"
                                          fullWidth
                                          type="number"
                                          disabled={previewOnly}
                                          inputProps={{ min: 0, step: 'any' }}
                                          value={row.unitPrice}
                                          onChange={(e) =>
                                            setItems((prev) =>
                                              prev.map((r, i) =>
                                                i === idx
                                                  ? { ...r, unitPrice: Number(e.target.value) || 0 }
                                                  : r
                                              )
                                            )
                                          }
                                          sx={{ '& .MuiInputBase-input': { px: 0.75, fontSize: '0.82rem' } }}
                                        />
                                      </TableCell>
                                      {template.supportsGst && (
                                        <TableCell>
                                          <Stack spacing={0.25}>
                                            <TextField
                                              select
                                              size="small"
                                              fullWidth
                                              disabled={previewOnly}
                                              value={row.gstRate}
                                              onChange={(e) =>
                                                setItems((prev) =>
                                                  prev.map((r, i) =>
                                                    i === idx
                                                      ? { ...r, gstRate: Number(e.target.value) }
                                                      : r
                                                  )
                                                )
                                              }
                                              sx={{ '& .MuiSelect-select': { px: 0.75, fontSize: '0.82rem' } }}
                                            >
                                              {GST_RATES.map((rate) => (
                                                <MenuItem key={rate} value={rate}>
                                                  {rate}%
                                                </MenuItem>
                                              ))}
                                            </TextField>
                                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem', pl: 0.25 }}>
                                              Incl.
                                            </Typography>
                                          </Stack>
                                        </TableCell>
                                      )}
                                      <TableCell align="right" sx={{ fontWeight: 600 }}>
                                        <Box sx={{ fontSize: '0.82rem', wordBreak: 'break-word' }}>
                                          {formatCurrency(calcRow?.lineTotal ?? 0, currencyCode)}
                                        </Box>
                                        {template.supportsGst && (
                                          <Typography
                                            variant="caption"
                                            color="text.secondary"
                                            display="block"
                                            sx={{ fontSize: '0.68rem', lineHeight: 1.2 }}
                                          >
                                            Taxable: {formatCurrency(calcRow?.taxableAmount ?? 0, currencyCode)}
                                          </Typography>
                                        )}
                                      </TableCell>
                                      <TableCell align="center">
                                        <IconButton
                                          size="small"
                                          color="error"
                                          disabled={items.length <= 1 || previewOnly}
                                          onClick={() => {
                                            const nextItems = items.filter((_, i) => i !== idx);
                                            setItems(nextItems);
                                            if (idx === 0 && nextItems[0]) {
                                              setDynamicValues((prev) => ({
                                                ...prev,
                                                package_name: nextItems[0].itemName,
                                              }));
                                            }
                                          }}
                                          aria-label="Remove item row"
                                        >
                                          <DeleteOutlineIcon fontSize="small" />
                                        </IconButton>
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </TableContainer>
                        )
                      ) : (
                      <TableContainer>
                        <Table size="small">
                          <TableHead>
                            <TableRow>
                              <TableCell sx={{ minWidth: 160 }}>Product / Service</TableCell>
                              <TableCell sx={{ minWidth: 180 }}>Description</TableCell>
                              <TableCell sx={{ minWidth: 95 }}>HSN/SAC</TableCell>
                              <TableCell sx={{ minWidth: 80 }}>Qty</TableCell>
                              <TableCell sx={{ minWidth: 110 }}>
                                {calculationMode === 'INCLUSIVE' ? 'Amount (Incl. GST)' : 'Rate'}
                              </TableCell>
                              <TableCell sx={{ minWidth: 120 }}>Discount</TableCell>
                              {template.supportsGst && <TableCell sx={{ minWidth: 85 }}>GST %</TableCell>}
                              <TableCell align="right" sx={{ minWidth: 110 }}>Line Total</TableCell>
                              <TableCell />
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {items.map((row, idx) => {
                              const calcRow = calculation.items[idx];
                              return (
                                <TableRow key={row.id}>
                                  <TableCell>
                                    <TextField
                                      select
                                      size="small"
                                      fullWidth
                                      value={row.productId || ''}
                                      onChange={(e) => handleProductSelect(idx, e.target.value)}
                                    >
                                      <MenuItem value="">Custom Item</MenuItem>
                                      {products
                                        .filter((p) => p.isActive)
                                        .map((p) => (
                                          <MenuItem key={p.id} value={p.id}>
                                            {p.name}
                                          </MenuItem>
                                        ))}
                                    </TextField>
                                  </TableCell>
                                  <TableCell>
                                    <Stack spacing={0.5}>
                                      <TextField
                                        size="small"
                                        fullWidth
                                        placeholder="Item name"
                                        value={row.itemName}
                                        onChange={(e) =>
                                          setItems((prev) =>
                                            prev.map((r, i) => (i === idx ? { ...r, itemName: e.target.value } : r))
                                          )
                                        }
                                      />
                                      <TextField
                                        size="small"
                                        fullWidth
                                        placeholder="Detailed description / itinerary (optional)"
                                        value={row.description || ''}
                                        onChange={(e) =>
                                          setItems((prev) =>
                                            prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r))
                                          )
                                        }
                                      />
                                    </Stack>
                                  </TableCell>
                                  <TableCell>
                                    <TextField
                                      size="small"
                                      value={row.hsnSac}
                                      onChange={(e) =>
                                        setItems((prev) =>
                                          prev.map((r, i) => (i === idx ? { ...r, hsnSac: e.target.value } : r))
                                        )
                                      }
                                    />
                                  </TableCell>
                                  <TableCell>
                                    <TextField
                                      size="small"
                                      type="number"
                                      inputProps={{ min: 0.01, step: 'any' }}
                                      value={row.quantity}
                                      onChange={(e) =>
                                        setItems((prev) =>
                                          prev.map((r, i) =>
                                            i === idx ? { ...r, quantity: Number(e.target.value) || 0 } : r
                                          )
                                        )
                                      }
                                    />
                                  </TableCell>
                                  <TableCell>
                                    <TextField
                                      size="small"
                                      type="number"
                                      inputProps={{ min: 0, step: 'any' }}
                                      value={row.unitPrice}
                                      onChange={(e) =>
                                        setItems((prev) =>
                                          prev.map((r, i) =>
                                            i === idx ? { ...r, unitPrice: Number(e.target.value) || 0 } : r
                                          )
                                        )
                                      }
                                    />
                                  </TableCell>
                                  <TableCell>
                                    <Stack direction="row" spacing={0.5}>
                                      <TextField
                                        select
                                        size="small"
                                        value={row.discountType}
                                        sx={{ width: 65 }}
                                        onChange={(e) =>
                                          setItems((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? { ...r, discountType: e.target.value as DiscountType } : r
                                            )
                                          )
                                        }
                                      >
                                        <MenuItem value="NONE">—</MenuItem>
                                        <MenuItem value="FIXED">₹</MenuItem>
                                        <MenuItem value="PERCENT">%</MenuItem>
                                      </TextField>
                                      {row.discountType !== 'NONE' && (
                                        <TextField
                                          size="small"
                                          type="number"
                                          sx={{ width: 65 }}
                                          value={row.discountValue}
                                          onChange={(e) =>
                                            setItems((prev) =>
                                              prev.map((r, i) =>
                                                i === idx ? { ...r, discountValue: Number(e.target.value) || 0 } : r
                                              )
                                            )
                                          }
                                        />
                                      )}
                                    </Stack>
                                  </TableCell>
                                  {template.supportsGst && (
                                    <TableCell>
                                      <Stack spacing={0.25}>
                                        <TextField
                                          select
                                          size="small"
                                          value={row.gstRate}
                                          onChange={(e) =>
                                            setItems((prev) =>
                                              prev.map((r, i) =>
                                                i === idx ? { ...r, gstRate: Number(e.target.value) } : r
                                              )
                                            )
                                          }
                                        >
                                          {GST_RATES.map((rate) => (
                                            <MenuItem key={rate} value={rate}>
                                              {rate}%
                                            </MenuItem>
                                          ))}
                                        </TextField>
                                        <FormControlLabel
                                          control={
                                            <Checkbox
                                              size="small"
                                              sx={{ py: 0 }}
                                              checked={Boolean(row.isTaxInclusive)}
                                              onChange={(e) =>
                                                setItems((prev) =>
                                                  prev.map((r, i) =>
                                                    i === idx ? { ...r, isTaxInclusive: e.target.checked } : r
                                                  )
                                                )
                                              }
                                            />
                                          }
                                          label={<Typography variant="caption">Incl.</Typography>}
                                          sx={{ mr: 0 }}
                                        />
                                      </Stack>
                                    </TableCell>
                                  )}
                                  <TableCell align="right" sx={{ fontWeight: 600 }}>
                                    <Box>{formatCurrency(calcRow?.lineTotal ?? 0, currencyCode)}</Box>
                                    {row.isTaxInclusive && template.supportsGst && (
                                      <Typography variant="caption" color="text.secondary" display="block">
                                        Taxable: {formatCurrency(calcRow?.taxableAmount ?? 0, currencyCode)}
                                      </Typography>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    <IconButton
                                      size="small"
                                      color="error"
                                      disabled={items.length <= 1 || previewOnly}
                                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                                      aria-label="Remove item row"
                                    >
                                      <DeleteOutlineIcon fontSize="small" />
                                    </IconButton>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </TableContainer>
                      )}
                    </CardContent>
                  </Card>
                );
              }

              return (
                <Card key={sec.id}>
                  <CardContent>
                    <Typography variant="subtitle1" fontWeight={700} mb={2}>
                      {sec.title}
                    </Typography>
                    <Grid container spacing={2}>
                      {secFields.map((field) => {
                        if (field.fieldType === 'hidden' || !evaluateVisibilityRule(field.visibilityRule, dynamicValues)) {
                          return null;
                        }
                        const span = field.colSpan ?? (sec.columns === 1 ? 12 : sec.columns === 3 ? 4 : 6);
                        return (
                          <Grid key={field.id} size={{ xs: 12, sm: span }}>
                            {renderDynamicField(field)}
                          </Grid>
                        );
                      })}
                    </Grid>
                  </CardContent>
                </Card>
              );
            })}

            {/* Payment & Settlement Status */}
            <Card>
              <CardContent>
                <Typography variant="subtitle1" fontWeight={700} mb={1.5}>
                  Payment & Settlement Status
                </Typography>
                <Grid container spacing={2} alignItems="center">
                  <Grid size={{ xs: 12, sm: settlementStatus === 'UNPAID' ? 6 : 4 }}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Payment Status"
                      disabled={previewOnly}
                      value={settlementStatus}
                      onChange={(e) => {
                        const next = (isTourOperator ? 'PAID' : e.target.value) as 'UNPAID' | 'PAID' | 'PARTIALLY_PAID';
                        setSettlementStatus(next);
                        if (next === 'PAID') setSettlementAmount(resolvedGrandTotal);
                        else if (next === 'UNPAID') setSettlementAmount(0);
                      }}
                    >
                      {!isTourOperator && <MenuItem value="UNPAID">Unpaid (Due)</MenuItem>}
                      <MenuItem value="PAID" disabled={!canRecordPayment || !canMarkPaid}>
                        Paid (Full Settlement)
                      </MenuItem>
                      {!isTourOperator && (
                        <MenuItem value="PARTIALLY_PAID" disabled={!canRecordPayment || !canRecordPartialPayment}>
                          Partially Paid
                        </MenuItem>
                      )}
                    </TextField>
                  </Grid>

                  {settlementStatus !== 'UNPAID' && (
                    <>
                      <Grid size={{ xs: 6, sm: 3 }}>
                        <TextField
                          fullWidth
                          size="small"
                          type="number"
                          label={`Amount Paid (${currencyCode})`}
                          disabled={previewOnly || settlementStatus === 'PAID'}
                          inputProps={{ min: 0, step: 'any' }}
                          value={settlementStatus === 'PAID' ? resolvedGrandTotal : settlementAmount}
                          onChange={(e) => setSettlementAmount(Number(e.target.value) || 0)}
                        />
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2.5 }}>
                        <TextField
                          select
                          fullWidth
                          size="small"
                          label="Method"
                          disabled={previewOnly}
                          value={settlementMethod}
                          onChange={(e) => {
                            const nextMethod = e.target.value as PaymentMethod;
                            setSettlementMethod(nextMethod);
                            if (template.fields.some((f) => f.fieldKey === 'reconciliation_channel')) {
                              handleFieldChange(
                                'reconciliation_channel',
                                nextMethod === 'CARD' ? 'CC' : nextMethod
                              );
                            }
                          }}
                        >
                          <MenuItem value="UPI">UPI</MenuItem>
                          <MenuItem value="CARD">Card (CC)</MenuItem>
                          <MenuItem value="BANK_TRANSFER">Bank Transfer</MenuItem>
                          <MenuItem value="CASH">Cash</MenuItem>
                          <MenuItem value="CHEQUE">Cheque</MenuItem>
                          <MenuItem value="OTHER">Other</MenuItem>
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 2.5 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Payment Ref / UTR"
                          disabled={previewOnly}
                          value={settlementReference}
                          onChange={(e) => setSettlementReference(e.target.value)}
                        />
                      </Grid>
                    </>
                  )}
                </Grid>
                {!canRecordPayment && (
                  <Typography variant="caption" color="text.secondary" display="block" mt={1}>
                    Only users with <code>payments:write</code> (Accounts Manager / Admin) can record Paid or Partial settlements directly during invoice issuance.
                  </Typography>
                )}
              </CardContent>
            </Card>

            {/* Discounts, Additional Charges & Notes */}
            <Card>
              <CardContent>
                <Typography variant="subtitle1" fontWeight={700} mb={2}>
                  Invoice Adjustments, Notes & Terms
                </Typography>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 6, sm: 4 }}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Invoice Discount Type"
                      value={invoiceDiscountType}
                      onChange={(e) => setInvoiceDiscountType(e.target.value as DiscountType)}
                    >
                      <MenuItem value="NONE">None</MenuItem>
                      <MenuItem value="FIXED">Fixed Amount</MenuItem>
                      <MenuItem value="PERCENT">Percentage (%)</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 4 }}>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      label="Discount Value"
                      disabled={invoiceDiscountType === 'NONE'}
                      value={invoiceDiscountValue}
                      onChange={(e) => setInvoiceDiscountValue(Number(e.target.value) || 0)}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      label="Shipping / Additional Charges"
                      value={additionalCharges}
                      onChange={(e) => setAdditionalCharges(Number(e.target.value) || 0)}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      size="small"
                      multiline
                      rows={2}
                      label="Customer Notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      size="small"
                      multiline
                      rows={2}
                      label="Terms & Conditions"
                      value={terms}
                      onChange={(e) => setTerms(e.target.value)}
                    />
                  </Grid>
                </Grid>
              </CardContent>
            </Card>
          </Stack>
        </Grid>

        {/* Live Authoritative Summary Dock */}
        <Grid size={{ xs: 12, lg: 4 }}>
          <Card sx={{ position: { lg: 'sticky' }, top: { lg: 84 } }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Calculation Summary
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block" mb={2}>
                Tax Mode: <strong>{calculation.breakdown.taxMode.replace(/_/g, ' ')}</strong>
              </Typography>

              <Stack spacing={1} aria-live="polite">
                {Number(calculation.breakdown.discountAmount) > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">Discount:</Typography>
                    <Typography variant="body2">-{formatCurrency(calculation.breakdown.discountAmount, currencyCode)}</Typography>
                  </Stack>
                )}
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">Taxable Subtotal:</Typography>
                  <Typography variant="body2">{formatCurrency(calculation.breakdown.taxableAmount, currencyCode)}</Typography>
                </Stack>
                {Number(calculation.breakdown.cgstAmount) > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">Central GST (CGST):</Typography>
                    <Typography variant="body2">{formatCurrency(calculation.breakdown.cgstAmount, currencyCode)}</Typography>
                  </Stack>
                )}
                {Number(calculation.breakdown.sgstAmount) > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">State GST (SGST):</Typography>
                    <Typography variant="body2">{formatCurrency(calculation.breakdown.sgstAmount, currencyCode)}</Typography>
                  </Stack>
                )}
                {Number(calculation.breakdown.utgstAmount) > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">UTGST:</Typography>
                    <Typography variant="body2">{formatCurrency(calculation.breakdown.utgstAmount, currencyCode)}</Typography>
                  </Stack>
                )}
                {Number(calculation.breakdown.igstAmount) > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">Integrated GST (IGST):</Typography>
                    <Typography variant="body2">{formatCurrency(calculation.breakdown.igstAmount, currencyCode)}</Typography>
                  </Stack>
                )}
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" fontWeight={700}>
                    Total Tax ({Number(calculation.breakdown.igstAmount) > 0 ? 'IGST' : Number(calculation.breakdown.utgstAmount) > 0 ? 'CGST+UTGST' : 'CGST+SGST'}):
                  </Typography>
                  <Typography variant="body2" fontWeight={700}>
                    {formatCurrency(calculation.breakdown.totalTaxAmount, currencyCode)}
                  </Typography>
                </Stack>
                {Number(calculation.breakdown.additionalCharges) > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">Additional Charges:</Typography>
                    <Typography variant="body2">{formatCurrency(calculation.breakdown.additionalCharges, currencyCode)}</Typography>
                  </Stack>
                )}
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">Round-off:</Typography>
                  <Typography variant="body2">
                    {Number(calculation.breakdown.roundingAdjustment) < 0
                      ? `-${formatCurrency(Math.abs(Number(calculation.breakdown.roundingAdjustment)), currencyCode)}`
                      : formatCurrency(calculation.breakdown.roundingAdjustment, currencyCode)}
                  </Typography>
                </Stack>
                <Divider sx={{ my: 1 }} />
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="subtitle1" fontWeight={800}>Grand Total ({currencyCode}):</Typography>
                  <Typography variant="subtitle1" fontWeight={800} color="primary">
                    {formatCurrency(calculation.breakdown.grandTotal, currencyCode)}
                  </Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" fontWeight={700} color="success.main">Amount Paid / Received:</Typography>
                  <Typography variant="body2" fontWeight={700} color="success.main">
                    {formatCurrency(effectivePaidAmount, currencyCode)}
                  </Typography>
                </Stack>
                {effectiveOutstanding > 0 && effectivePaidAmount > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" fontWeight={700} color="warning.main">Outstanding Amount:</Typography>
                    <Typography variant="body2" fontWeight={700} color="warning.main">
                      {formatCurrency(effectiveOutstanding, currencyCode)}
                    </Typography>
                  </Stack>
                )}
                <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                  {calculation.breakdown.amountInWords}
                </Typography>
              </Stack>

              <Stack spacing={1.25} mt={3}>
                <Button
                  variant="outlined"
                  startIcon={<VisibilityOutlinedIcon />}
                  onClick={() => setPreviewOpen(true)}
                >
                  Live Invoice Preview
                </Button>
                {!previewOnly && (
                  <>
                    <Button
                      type="button"
                      variant="outlined"
                      startIcon={saving && submittingMode === 'DRAFT' ? <CircularProgress size={16} /> : <SaveOutlinedIcon />}
                      disabled={saving || isAlreadyIssued}
                      onClick={() => handleAction('DRAFT')}
                    >
                      {saving && submittingMode === 'DRAFT' ? 'Saving Draft...' : 'Save as Draft'}
                    </Button>
                    <Button
                      type="button"
                      variant="contained"
                      size="large"
                      startIcon={saving && submittingMode === 'FINAL' ? <CircularProgress size={18} color="inherit" /> : <CheckCircleOutlineIcon />}
                      disabled={saving || isAlreadyIssued}
                      onClick={() => handleAction('FINAL')}
                    >
                      {saving && submittingMode === 'FINAL' ? 'Finalizing Invoice...' : 'Finalize & Issue Invoice'}
                    </Button>
                  </>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Dialog open={previewOpen} onClose={() => setPreviewOpen(false)} maxWidth="lg" fullWidth>
        <DialogTitle>Live Invoice Preview</DialogTitle>
        <DialogContent sx={{ bgcolor: '#F1F5F9', py: 3 }}>
          <InvoiceDocumentPreview
            template={template}
            company={company}
            customer={selectedCustomer}
            invoiceNumber={
              initialInvoice?.invoiceNumber ??
              (isTourOperator && /^[A-Z0-9]{3}$/.test(customInvoiceCode)
                ? `${TOUR_FIXED_INVOICE_PREFIX}${customInvoiceCode}`
                : null)
            }
            invoiceDate={invoiceDate}
            dueDate={dueDate}
            placeOfSupplyCode={placeOfSupplyCode}
            currencyCode={currencyCode}
            isReverseCharge={isReverseCharge}
            dynamicFieldValues={dynamicValues}
            items={calculation.items}
            breakdown={calculation.breakdown}
            paymentStatus={settlementStatus}
            paidAmount={effectivePaidAmount}
            outstandingAmount={effectiveOutstanding}
            latestPaymentMethod={settlementStatus === 'UNPAID' ? undefined : settlementMethod}
            notes={notes}
            termsAndConditions={terms}
            zoom={0.85}
          />
        </DialogContent>
      </Dialog>
    </Box>
  );
};
