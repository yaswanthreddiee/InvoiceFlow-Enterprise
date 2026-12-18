import { Prisma } from '@prisma/client';
import { getPrisma } from '../../db/prisma.js';
import type { AuthUserContext } from '../../middleware/auth.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';
import {
  amountToIndianWords,
  calculationService,
  type RawLineItemInput,
  type TransactionTaxType,
} from '../calculations/calculation.service.js';
import {
  companyService,
  ensureTourOperatorSequence,
  TOUR_OPERATOR_FIXED_PREFIX,
  TOUR_OPERATOR_SEQUENCE_KEY,
} from '../company/company.service.js';
import { INDIAN_STATES } from '../../constants/indianStates.js';
import { dynamicFormService } from '../dynamic-forms/dynamicForm.service.js';
import { fileService } from '../files/file.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { generateUniquePaymentNumber } from '../payments/payment.service.js';
import { normalizeDateOnly, validateTourOperatorBookingDates } from '../../shared/dateOnly.js';

export interface CustomCustomerPayload {
  name: string;
  billingAddress?: string;
  mobileNumber?: string;
  email?: string;
  gstin?: string;
  stateCode?: string;
  stateName?: string;
  pinCode?: string;
}

export interface SaveInvoiceInput {
  id?: string;
  templateId: string;
  customerId?: string | null;
  customCustomer?: CustomCustomerPayload | null;
  saveAsCustomer?: boolean;
  invoiceDate: string;
  dueDate?: string;
  placeOfSupplyCode?: string;
  taxType?: TransactionTaxType;
  targetInclusiveGrandTotal?: number | null;
  isReverseCharge?: boolean;
  currencyCode?: string;
  exchangeRate?: number;
  invoiceDiscountType?: 'NONE' | 'FIXED' | 'PERCENT';
  invoiceDiscountValue?: number;
  additionalCharges?: number;
  dynamicFieldValues?: Record<string, unknown>;
  items: RawLineItemInput[];
  notes?: string;
  termsAndConditions?: string;
}

function resolveInvoiceCustomer(inv: {
  customer: {
    id: string;
    customerCode: string;
    name: string;
    email: string | null;
    mobileNumber: string | null;
    gstin: string | null;
    pan: string | null;
    billingAddress: string | null;
    shippingAddress: string | null;
    stateCode: string | null;
    stateName: string | null;
    pinCode: string | null;
  } | null;
  customCustomer: unknown;
  placeOfSupplyCode: string;
  snapshot?: { customerSnapshot: unknown } | null;
}) {
  const custSnap = (inv.snapshot?.customerSnapshot as Record<string, unknown> | null) || null;
  const custom = (inv.customCustomer as Record<string, unknown> | null) || null;
  const c = inv.customer;
  return {
    id: (custSnap?.id as string | undefined) ?? c?.id ?? null,
    customerCode: (custSnap?.customerCode as string | undefined) ?? c?.customerCode ?? undefined,
    name: String(custSnap?.name || c?.name || custom?.name || 'Walk-in Customer'),
    email: String(custSnap?.email ?? c?.email ?? custom?.email ?? ''),
    mobileNumber: String(custSnap?.mobileNumber ?? c?.mobileNumber ?? custom?.mobileNumber ?? ''),
    gstin: (custSnap?.gstin as string | undefined) ?? c?.gstin ?? (custom?.gstin as string | undefined) ?? undefined,
    pan: (custSnap?.pan as string | undefined) ?? c?.pan ?? undefined,
    billingAddress: String(custSnap?.billingAddress ?? c?.billingAddress ?? custom?.billingAddress ?? ''),
    shippingAddress: (custSnap?.shippingAddress as string | undefined) ?? c?.shippingAddress ?? undefined,
    stateCode: String(custSnap?.stateCode || c?.stateCode || custom?.stateCode || inv.placeOfSupplyCode),
    stateName: String(custSnap?.stateName || c?.stateName || custom?.stateName || ''),
    pinCode: String(custSnap?.pinCode ?? c?.pinCode ?? custom?.pinCode ?? ''),
    customCustomer: custom as CustomCustomerPayload | null,
  };
}

export function formatAddressParts(
  addr: unknown,
  stateName: unknown,
  pinCode: unknown,
  city?: unknown
): string {
  const clean = (v: unknown) =>
    String(v ?? '')
      .trim()
      .replace(/^[\s,\-]+|[\s,\-]+$/g, '')
      .trim();

  const rawBase = clean(addr);
  const parts = rawBase
    .split(',')
    .map((p) => clean(p))
    .filter(Boolean);

  const cityStr = clean(city);
  if (cityStr && !parts.some((p) => p.toLowerCase() === cityStr.toLowerCase())) {
    parts.push(cityStr);
  }

  const stateStr = clean(stateName);
  if (stateStr && !parts.some((p) => p.toLowerCase().includes(stateStr.toLowerCase()))) {
    parts.push(stateStr);
  }

  const baseLine = parts.join(', ');
  const zip = clean(pinCode);
  if (!zip) return baseLine;
  if (!baseLine) return zip;
  return baseLine.includes(zip) ? baseLine : `${baseLine} - ${zip}`;
}

function serializeInvoice(
  inv: Prisma.InvoiceGetPayload<{
    include: {
      template: true;
      templateVersion: true;
      customer: true;
      createdBy: true;
      items: true;
      snapshot: true;
      payments: true;
    };
  }>,
  activities: Array<{ id: string; action: string; actorName: string; timestamp: string; details: string }> = []
) {
  const snapBreak = (inv.snapshot?.calculationBreakdown as Record<string, unknown>) || null;
  const resolved = resolveInvoiceCustomer(inv);
  const dynamicRaw = (inv.dynamicFieldValues as Record<string, unknown>) || {};
  const totalTax =
    Number(inv.cgstAmount) + Number(inv.sgstAmount) + Number(inv.igstAmount) + Number(inv.utgstAmount);
  const completedPayments = (inv.payments ?? []).filter((p) => p.status === 'COMPLETED');
  const latestPayment = completedPayments[0];

  const customerAddress = formatAddressParts(
    resolved.billingAddress,
    resolved.stateName,
    resolved.pinCode,
    (resolved.customCustomer as { city?: string } | null)?.city
  );

  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    templateId: inv.templateId,
    templateName: inv.template.name,
    templateVersionNumber: inv.templateVersion.versionNumber,
    customerId: inv.customerId,
    customCustomer: resolved.customCustomer,
    customerName: resolved.name,
    customerAddress,
    customerPhone: resolved.mobileNumber,
    customerEmail: resolved.email,
    customerGstin: resolved.gstin,
    customerStateCode: resolved.stateCode,
    customerStateName: resolved.stateName,
    customerPinCode: resolved.pinCode,
    createdById: inv.createdById,
    createdByName: inv.createdBy.name,
    documentStatus: inv.documentStatus,
    paymentStatus: inv.paymentStatus,
    invoiceDate: inv.invoiceDate.toISOString().slice(0, 10),
    dueDate: inv.dueDate ? inv.dueDate.toISOString().slice(0, 10) : '',
    placeOfSupplyCode: inv.placeOfSupplyCode,
    taxType: (dynamicRaw.__taxType as TransactionTaxType | undefined) || 'AUTO',
    targetInclusiveGrandTotal:
      dynamicRaw.__targetInclusiveGrandTotal !== undefined
        ? (dynamicRaw.__targetInclusiveGrandTotal as number | null)
        : null,
    isReverseCharge: inv.isReverseCharge,
    currencyCode: inv.currencyCode,
    exchangeRate: Number(inv.exchangeRate),
    invoiceDiscountType: inv.invoiceDiscountType,
    invoiceDiscountValue: Number(inv.invoiceDiscountValue),
    additionalCharges: Number(inv.additionalCharges),
    dynamicFieldValues: dynamicRaw,
    items: inv.items
      .sort((a, b) => a.lineOrder - b.lineOrder)
      .map((item) => ({
        id: item.id,
        productId: item.productId ?? undefined,
        itemName: item.itemName,
        description: item.description ?? undefined,
        hsnSac: item.hsnSac,
        quantity: Number(item.quantity),
        unit: item.unit,
        unitPrice: Number(item.unitPrice),
        discountType: item.discountType,
        discountValue: Number(item.discountValue),
        discountAmount: Number(item.discountAmount),
        gstRate: Number(item.gstRate),
        taxTreatment: item.taxTreatment,
        isTaxInclusive: item.isTaxInclusive,
        taxableAmount: Number(item.taxableAmount),
        cgstAmount: Number(item.cgstAmount),
        sgstAmount: Number(item.sgstAmount),
        igstAmount: Number(item.igstAmount),
        utgstAmount: Number(item.utgstAmount),
        lineTotal: Number(item.lineTotal),
        customColumns: item.customColumns as Record<string, unknown>,
      })),
    breakdown: snapBreak || {
      taxMode:
        totalTax === 0
          ? 'EXEMPT_OR_ZERO'
          : Number(inv.igstAmount) > 0
          ? 'INTER_STATE_IGST'
          : Number(inv.utgstAmount) > 0
          ? 'INTRA_STATE_CGST_UTGST'
          : 'INTRA_STATE_CGST_SGST',
      subtotalAmount: Number(inv.subtotalAmount).toFixed(2),
      discountAmount: Number(inv.discountAmount).toFixed(2),
      taxableAmount: Number(inv.taxableAmount).toFixed(2),
      cgstAmount: Number(inv.cgstAmount).toFixed(2),
      sgstAmount: Number(inv.sgstAmount).toFixed(2),
      igstAmount: Number(inv.igstAmount).toFixed(2),
      utgstAmount: Number(inv.utgstAmount).toFixed(2),
      totalTaxAmount: totalTax.toFixed(2),
      additionalCharges: Number(inv.additionalCharges).toFixed(2),
      roundingAdjustment: Number(inv.roundingAdjustment).toFixed(2),
      grandTotal: Number(inv.grandTotal).toFixed(2),
      amountInWords: inv.snapshot?.amountInWords || amountToIndianWords(Number(inv.grandTotal), inv.currencyCode),
    },
    paidAmount: Number(inv.paidAmount),
    outstandingAmount: Number(inv.outstandingAmount),
    latestPaymentMethod: latestPayment?.paymentMethod,
    latestPdfFileId: inv.latestPdfFileId ?? null,
    pdfStatus: inv.latestPdfFileId ? 'READY' : 'NOT_GENERATED',
    notes: inv.notes ?? undefined,
    termsAndConditions: inv.termsAndConditions ?? undefined,
    cancelReason: inv.cancelReason ?? undefined,
    finalizedAt: inv.finalizedAt?.toISOString(),
    issuedAt: inv.issuedAt?.toISOString(),
    createdAt: inv.createdAt.toISOString(),
    updatedAt: inv.updatedAt.toISOString(),
    activities,
  };
}

const INVOICE_INCLUDE = {
  template: true,
  templateVersion: true,
  customer: true,
  createdBy: true,
  items: true,
  snapshot: true,
  payments: { orderBy: { paymentDate: 'desc' } },
} as const;

const INVOICE_LIST_INCLUDE = {
  template: { select: { id: true, name: true, code: true } },
  templateVersion: { select: { versionNumber: true } },
  customer: {
    select: {
      id: true,
      customerCode: true,
      name: true,
      email: true,
      mobileNumber: true,
      gstin: true,
      pan: true,
      billingAddress: true,
      shippingAddress: true,
      stateCode: true,
      stateName: true,
      pinCode: true,
    },
  },
  createdBy: { select: { id: true, name: true } },
  items: true,
  snapshot: {
    select: {
      customerSnapshot: true,
      calculationBreakdown: true,
      amountInWords: true,
    },
  },
  payments: {
    select: { id: true, status: true, paymentMethod: true, paymentDate: true },
    orderBy: { paymentDate: 'desc' },
  },
} as const;

export const invoiceService = {
  async list(
    user: AuthUserContext,
    filters: { status?: string; paymentStatus?: string; customerId?: string; search?: string; limit?: number; offset?: number }
  ) {
    const prisma = await getPrisma();
    const canReadAll = user.permissions.includes('invoices:read_all');

    const where: Prisma.InvoiceWhereInput = {
      ...(canReadAll ? {} : { createdById: user.id }),
      ...(filters.status ? { documentStatus: filters.status } : {}),
      ...(filters.paymentStatus ? { paymentStatus: filters.paymentStatus } : {}),
      ...(filters.customerId ? { customerId: filters.customerId } : {}),
    };

    const rows = await prisma.invoice.findMany({
      where,
      include: INVOICE_LIST_INCLUDE,
      orderBy: { createdAt: 'desc' },
      ...(typeof filters.limit === 'number' && filters.limit > 0 ? { take: Math.min(filters.limit, 500) } : {}),
      ...(typeof filters.offset === 'number' && filters.offset >= 0 ? { skip: filters.offset } : {}),
    });

    const serialized = rows.map((r) => serializeInvoice(r as unknown as Parameters<typeof serializeInvoice>[0]));
    if (!filters.search) return serialized;
    const q = filters.search.toLowerCase();
    return serialized.filter(
      (r) =>
        (r.invoiceNumber || '').toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.templateName.toLowerCase().includes(q)
    );
  },

  async getById(id: string, user: AuthUserContext) {
    const prisma = await getPrisma();
    const inv = await prisma.invoice.findUnique({ where: { id }, include: INVOICE_INCLUDE });
    if (!inv) throw new NotFoundError('Invoice not found');

    if (!user.permissions.includes('invoices:read_all') && inv.createdById !== user.id) {
      throw new ForbiddenError('You do not have permission to view this invoice');
    }

    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'INVOICE', entityId: id },
      include: { actor: true },
      orderBy: { createdAt: 'asc' },
    });

    const activities = audits.map((a) => ({
      id: a.id,
      action: a.action,
      actorName: a.actor?.name || 'System',
      timestamp: a.createdAt.toISOString(),
      details: a.summary,
    }));

    return serializeInvoice(inv, activities);
  },

  async saveDraft(input: SaveInvoiceInput, user: AuthUserContext) {
    const prisma = await getPrisma();
    const normalizedInvoiceDate = normalizeDateOnly(input.invoiceDate);
    if (!normalizedInvoiceDate) {
      throw new ValidationError('Invoice Date must be a valid calendar date.');
    }
    const normalizedDueDate = input.dueDate ? normalizeDateOnly(input.dueDate) : null;
    if (input.dueDate && !normalizedDueDate) {
      throw new ValidationError('Due Date must be a valid calendar date.');
    }

    const tmpl = await prisma.template.findFirst({
      where: { id: input.templateId, deletedAt: null },
    });
    if (!tmpl) throw new NotFoundError('Template not found');
    const versionId = tmpl.activeVersionId;
    if (!versionId) throw new ValidationError('Template has no active version');

    if (tmpl.code === TOUR_OPERATOR_SEQUENCE_KEY) {
      try {
        validateTourOperatorBookingDates({
          invoiceDate: normalizedInvoiceDate,
          dynamicValues: (input.dynamicFieldValues || {}) as Record<string, unknown>,
          requireDates: false,
        });
      } catch (err) {
        throw new ValidationError(err instanceof Error ? err.message : 'Invalid Tour Operator booking dates');
      }
    }

    const company = await companyService.getProfile();
    let customer = input.customerId
      ? await prisma.customer.findFirst({ where: { id: input.customerId, deletedAt: null } })
      : null;

    if (input.customerId && !customer) {
      throw new NotFoundError('Customer not found');
    }

    let customCustomerPayload: CustomCustomerPayload | null = null;
    if (!customer) {
      const name = input.customCustomer?.name?.trim();
      if (!name) {
        throw new ValidationError('Select an existing customer or enter a Custom Customer Name');
      }
      const posCode = input.customCustomer?.stateCode || input.placeOfSupplyCode || company.stateCode;
      const posMeta = INDIAN_STATES.find((s) => s.code === posCode);
      customCustomerPayload = {
        name,
        billingAddress: input.customCustomer?.billingAddress?.trim() || '',
        mobileNumber: input.customCustomer?.mobileNumber?.trim() || '',
        email: input.customCustomer?.email?.trim() || '',
        gstin: input.customCustomer?.gstin?.trim() || '',
        stateCode: posCode,
        stateName: input.customCustomer?.stateName || posMeta?.name || '',
        pinCode: input.customCustomer?.pinCode?.trim() || '',
      };

      if (input.saveAsCustomer) {
        if (!user.permissions.includes('customers:write') && user.roleCode !== 'COMPANY_ADMIN') {
          throw new ForbiddenError('Missing required permission: customers:write');
        }
        const existingDup = await prisma.customer.findFirst({
          where: {
            deletedAt: null,
            OR: [
              ...(customCustomerPayload.gstin
                ? [{ gstin: { equals: customCustomerPayload.gstin, mode: 'insensitive' as const } }]
                : []),
              ...(customCustomerPayload.mobileNumber
                ? [
                    {
                      AND: [
                        { name: { equals: name, mode: 'insensitive' as const } },
                        { mobileNumber: customCustomerPayload.mobileNumber },
                      ],
                    },
                  ]
                : []),
              ...(customCustomerPayload.email
                ? [
                    {
                      AND: [
                        { name: { equals: name, mode: 'insensitive' as const } },
                        { email: { equals: customCustomerPayload.email, mode: 'insensitive' as const } },
                      ],
                    },
                  ]
                : []),
            ],
          },
        });
        if (existingDup) {
          customer = existingDup;
        } else {
          const custCount = await prisma.customer.count();
          customer = await prisma.customer.create({
            data: {
              customerCode: `CUST-${String(custCount + 1).padStart(4, '0')}`,
              customerType: customCustomerPayload.gstin ? 'BUSINESS' : 'INDIVIDUAL',
              name: customCustomerPayload.name,
              email: customCustomerPayload.email || null,
              mobileNumber: customCustomerPayload.mobileNumber || 'N/A',
              gstin: customCustomerPayload.gstin || null,
              billingAddress: customCustomerPayload.billingAddress || 'N/A',
              stateCode: posCode,
              stateName: customCustomerPayload.stateName || posMeta?.name || company.stateName,
              pinCode: customCustomerPayload.pinCode || '000000',
              isArchived: false,
            },
          });
        }
        customCustomerPayload = null;
      }
    }

    const version = await prisma.templateVersion.findUnique({
      where: { id: versionId },
      include: { calculations: { orderBy: { executionOrder: 'asc' } } },
    });

    const roundingMode =
      ((company.invoiceDefaults as Record<string, unknown>)?.roundingMode as
        | 'HALF_UP'
        | 'CEIL'
        | 'FLOOR'
        | 'NONE') || 'HALF_UP';

    const dynamicValues = {
      ...(input.dynamicFieldValues || {}),
      ...(input.taxType ? { __taxType: input.taxType } : {}),
      ...(input.targetInclusiveGrandTotal !== undefined
        ? { __targetInclusiveGrandTotal: input.targetInclusiveGrandTotal }
        : {}),
    };

    const resolvedPosCode =
      input.placeOfSupplyCode || customer?.stateCode || customCustomerPayload?.stateCode || company.stateCode;
    const customerDisplayName = customer?.name || customCustomerPayload?.name || 'Walk-in Customer';

    const calc = calculationService.calculate({
      companyStateCode: company.stateCode,
      placeOfSupplyCode: resolvedPosCode,
      taxType: input.taxType || (dynamicValues.__taxType as TransactionTaxType | undefined),
      targetInclusiveGrandTotal:
        input.targetInclusiveGrandTotal !== undefined
          ? input.targetInclusiveGrandTotal
          : (dynamicValues.__targetInclusiveGrandTotal as number | null | undefined),
      currencyCode: input.currencyCode || tmpl.defaultCurrency,
      isReverseCharge: Boolean(input.isReverseCharge),
      supportsGst: tmpl.supportsGst,
      invoiceDiscountType: input.invoiceDiscountType || 'NONE',
      invoiceDiscountValue: input.invoiceDiscountValue ?? 0,
      additionalCharges: input.additionalCharges ?? 0,
      roundingMode,
      items: input.items,
      customCalculations: version?.calculations ?? [],
    });

    const savedId = await prisma.$transaction(async (tx) => {
      if (input.id) {
        const existing = await tx.invoice.findUnique({ where: { id: input.id } });
        if (!existing) throw new NotFoundError('Invoice not found');
        if (existing.documentStatus !== 'DRAFT') {
          throw new ConflictError(
            'Finalized or issued invoices cannot be modified. Use Cancel/Void or Credit/Debit Notes.',
            'IMMUTABLE_INVOICE'
          );
        }
        if (!user.permissions.includes('invoices:read_all') && existing.createdById !== user.id) {
          throw new ForbiddenError('Cannot modify another employee draft');
        }

        await tx.invoiceItem.deleteMany({ where: { invoiceId: existing.id } });
        await tx.invoice.update({
          where: { id: existing.id },
          data: {
            customerId: customer?.id ?? null,
            customCustomer: customCustomerPayload
              ? (customCustomerPayload as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            invoiceDate: new Date(`${normalizedInvoiceDate}T00:00:00.000Z`),
            dueDate: normalizedDueDate ? new Date(`${normalizedDueDate}T00:00:00.000Z`) : null,
            placeOfSupplyCode: resolvedPosCode,
            isReverseCharge: Boolean(input.isReverseCharge),
            currencyCode: input.currencyCode || tmpl.defaultCurrency,
            exchangeRate: input.exchangeRate ?? 1,
            invoiceDiscountType: input.invoiceDiscountType || 'NONE',
            invoiceDiscountValue: input.invoiceDiscountValue ?? 0,
            subtotalAmount: Number(calc.breakdown.subtotalAmount),
            discountAmount: Number(calc.breakdown.discountAmount),
            taxableAmount: Number(calc.breakdown.taxableAmount),
            cgstAmount: Number(calc.breakdown.cgstAmount),
            sgstAmount: Number(calc.breakdown.sgstAmount),
            igstAmount: Number(calc.breakdown.igstAmount),
            utgstAmount: Number(calc.breakdown.utgstAmount),
            additionalCharges: Number(calc.breakdown.additionalCharges),
            roundingAdjustment: Number(calc.breakdown.roundingAdjustment),
            grandTotal: Number(calc.breakdown.grandTotal),
            outstandingAmount: Number(calc.breakdown.grandTotal) - Number(existing.paidAmount),
            dynamicFieldValues: dynamicValues as Prisma.InputJsonValue,
            notes: input.notes ?? null,
            termsAndConditions: input.termsAndConditions ?? null,
            items: {
              create: calc.items.map((item, idx) => ({
                productId: item.productId || null,
                lineOrder: idx + 1,
                itemName: item.itemName,
                description: item.description ?? null,
                hsnSac: item.hsnSac,
                quantity: item.quantity,
                unit: item.unit,
                unitPrice: item.unitPrice,
                discountType: item.discountType,
                discountValue: item.discountValue,
                discountAmount: item.discountAmount,
                gstRate: item.gstRate,
                taxTreatment: item.taxTreatment,
                isTaxInclusive: item.isTaxInclusive,
                taxableAmount: item.taxableAmount,
                cgstAmount: item.cgstAmount,
                sgstAmount: item.sgstAmount,
                igstAmount: item.igstAmount,
                utgstAmount: item.utgstAmount,
                lineTotal: item.lineTotal,
                customColumns: (item.customColumns || {}) as Prisma.InputJsonValue,
              })),
            },
          },
        });

        await auditService.record(
          {
            actorUserId: user.id,
            action: 'DRAFT_UPDATED',
            entityType: 'INVOICE',
            entityId: existing.id,
            summary: `Updated draft invoice for ${customerDisplayName}`,
          },
          tx
        );

        return existing.id;
      }

      const created = await tx.invoice.create({
        data: {
          templateId: tmpl.id,
          templateVersionId: versionId,
          customerId: customer?.id ?? null,
          customCustomer: customCustomerPayload
            ? (customCustomerPayload as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          createdById: user.id,
          documentStatus: 'DRAFT',
          paymentStatus: 'UNPAID',
          invoiceDate: new Date(`${normalizedInvoiceDate}T00:00:00.000Z`),
          dueDate: normalizedDueDate ? new Date(`${normalizedDueDate}T00:00:00.000Z`) : null,
          placeOfSupplyCode: resolvedPosCode,
          isReverseCharge: Boolean(input.isReverseCharge),
          currencyCode: input.currencyCode || tmpl.defaultCurrency,
          exchangeRate: input.exchangeRate ?? 1,
          invoiceDiscountType: input.invoiceDiscountType || 'NONE',
          invoiceDiscountValue: input.invoiceDiscountValue ?? 0,
          subtotalAmount: Number(calc.breakdown.subtotalAmount),
          discountAmount: Number(calc.breakdown.discountAmount),
          taxableAmount: Number(calc.breakdown.taxableAmount),
          cgstAmount: Number(calc.breakdown.cgstAmount),
          sgstAmount: Number(calc.breakdown.sgstAmount),
          igstAmount: Number(calc.breakdown.igstAmount),
          utgstAmount: Number(calc.breakdown.utgstAmount),
          additionalCharges: Number(calc.breakdown.additionalCharges),
          roundingAdjustment: Number(calc.breakdown.roundingAdjustment),
          grandTotal: Number(calc.breakdown.grandTotal),
          paidAmount: 0,
          outstandingAmount: Number(calc.breakdown.grandTotal),
          dynamicFieldValues: dynamicValues as Prisma.InputJsonValue,
          notes: input.notes ?? null,
          termsAndConditions: input.termsAndConditions ?? null,
          items: {
            create: calc.items.map((item, idx) => ({
              productId: item.productId || null,
              lineOrder: idx + 1,
              itemName: item.itemName,
              description: item.description ?? null,
              hsnSac: item.hsnSac,
              quantity: item.quantity,
              unit: item.unit,
              unitPrice: item.unitPrice,
              discountType: item.discountType,
              discountValue: item.discountValue,
              discountAmount: item.discountAmount,
              gstRate: item.gstRate,
              taxTreatment: item.taxTreatment,
              isTaxInclusive: item.isTaxInclusive,
              taxableAmount: item.taxableAmount,
              cgstAmount: item.cgstAmount,
              sgstAmount: item.sgstAmount,
              igstAmount: item.igstAmount,
              utgstAmount: item.utgstAmount,
              lineTotal: item.lineTotal,
              customColumns: (item.customColumns || {}) as Prisma.InputJsonValue,
            })),
          },
        },
      });

      await auditService.record(
        {
          actorUserId: user.id,
          action: 'DRAFT_CREATED',
          entityType: 'INVOICE',
          entityId: created.id,
          summary: `Created draft invoice using ${tmpl.name} for ${customerDisplayName}`,
        },
        tx
      );

      return created.id;
    });

    return this.getById(savedId, user);
  },

  async finalize(
    id: string,
    user: AuthUserContext,
    initialPayment?: {
      paymentStatus: 'UNPAID' | 'PAID' | 'PARTIALLY_PAID';
      amount: number;
      paymentMethod: string;
      transactionReference?: string;
      paymentDate?: string;
    },
    customInvoiceCode?: string,
    idempotencyKey?: string
  ) {
    const prisma = await getPrisma();
    const cleanIdempotencyKey = idempotencyKey?.trim() || undefined;

    if (cleanIdempotencyKey) {
      const existingByKey = await prisma.invoice.findUnique({
        where: { finalizationIdempotencyKey: cleanIdempotencyKey },
        select: { id: true, createdById: true, documentStatus: true },
      });
      if (existingByKey) {
        if (!user.permissions.includes('invoices:read_all') && existingByKey.createdById !== user.id) {
          throw new ForbiddenError('Cannot finalize another user invoice');
        }
        return this.getById(existingByKey.id, user);
      }
    }

    const draft = await prisma.invoice.findUnique({
      where: { id },
      include: { template: true, templateVersion: { include: { calculations: true } }, customer: true, items: true },
    });
    if (!draft) throw new NotFoundError('Invoice not found');
    if (draft.documentStatus !== 'DRAFT') {
      if (cleanIdempotencyKey && draft.finalizationIdempotencyKey === cleanIdempotencyKey) {
        return this.getById(draft.id, user);
      }
      throw new ConflictError('Invoice is already finalized or cancelled', 'ALREADY_FINALIZED');
    }
    if (draft.invoiceNumber) {
      throw new ConflictError('Existing finalized invoice number cannot be overwritten', 'IMMUTABLE_INVOICE_NUMBER');
    }
    if (!user.permissions.includes('invoices:read_all') && draft.createdById !== user.id) {
      throw new ForbiddenError('Cannot finalize another user invoice');
    }

    // Strict dynamic validation on FINALIZE
    await dynamicFormService.validateDynamicInput(
      draft.templateVersionId,
      draft.dynamicFieldValues as Record<string, unknown>,
      'FINAL'
    );

    const company = await companyService.getProfile();
    const roundingMode =
      ((company.invoiceDefaults as Record<string, unknown>)?.roundingMode as
        | 'HALF_UP'
        | 'CEIL'
        | 'FLOOR'
        | 'NONE') || 'HALF_UP';

    const dynamicRaw = (draft.dynamicFieldValues as Record<string, unknown>) || {};
    const draftCustomer = resolveInvoiceCustomer(draft);

    const isTourOperator = draft.template.code === TOUR_OPERATOR_SEQUENCE_KEY;
    if (isTourOperator) {
      try {
        validateTourOperatorBookingDates({
          invoiceDate: draft.invoiceDate,
          dynamicValues: dynamicRaw,
          requireDates: true,
        });
      } catch (err) {
        throw new ValidationError(err instanceof Error ? err.message : 'Invalid Tour Operator booking dates');
      }
    }
    let normalizedCustomCode = '';
    if (isTourOperator) {
      const rawCode = customInvoiceCode ?? dynamicRaw.__customInvoiceCode;
      normalizedCustomCode = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
      if (!/^[A-Z0-9]{3}$/.test(normalizedCustomCode)) {
        throw new ValidationError(
          'Custom Invoice Code (3 Characters) is required and must be exactly 3 characters (A-Z, 0-9).'
        );
      }
    }

    // Recompute authoritative backend totals before locking snapshot
    const calc = calculationService.calculate({
      companyStateCode: company.stateCode,
      placeOfSupplyCode: draft.placeOfSupplyCode,
      taxType: (dynamicRaw.__taxType as TransactionTaxType | undefined) || 'AUTO',
      targetInclusiveGrandTotal:
        dynamicRaw.__targetInclusiveGrandTotal !== undefined
          ? (dynamicRaw.__targetInclusiveGrandTotal as number | null)
          : undefined,
      currencyCode: draft.currencyCode,
      isReverseCharge: draft.isReverseCharge,
      supportsGst: draft.template.supportsGst,
      invoiceDiscountType: draft.invoiceDiscountType as 'NONE' | 'FIXED' | 'PERCENT',
      invoiceDiscountValue: Number(draft.invoiceDiscountValue),
      additionalCharges: Number(draft.additionalCharges),
      roundingMode,
      items: draft.items.map((i) => ({
        id: i.id,
        productId: i.productId ?? undefined,
        itemName: i.itemName,
        description: i.description ?? undefined,
        hsnSac: i.hsnSac,
        quantity: Number(i.quantity),
        unit: i.unit,
        unitPrice: Number(i.unitPrice),
        discountType: i.discountType as 'NONE' | 'FIXED' | 'PERCENT',
        discountValue: Number(i.discountValue),
        gstRate: Number(i.gstRate),
        taxTreatment: i.taxTreatment as 'TAXABLE' | 'EXEMPT' | 'NIL_RATED' | 'NON_GST',
        isTaxInclusive: i.isTaxInclusive,
      })),
      customCalculations: draft.templateVersion.calculations,
    });

    const grand = Number(calc.breakdown.grandTotal);
    const isAdmin = user.roleCode === 'COMPANY_ADMIN';

    if (initialPayment && initialPayment.paymentStatus !== 'UNPAID') {
      if (
        draft.template.code === TOUR_OPERATOR_SEQUENCE_KEY &&
        initialPayment.paymentStatus !== 'PAID'
      ) {
        throw new ValidationError('Tour Operator GST Tax Invoice only supports full Paid settlement.');
      }
      if (!isAdmin && !user.permissions.includes('payments:write')) {
        throw new ForbiddenError('Missing required permission: payments:write');
      }
      if (initialPayment.paymentStatus === 'PAID') {
        if (!isAdmin && !user.permissions.includes('payments:mark_paid')) {
          throw new ForbiddenError('Missing required permission: payments:mark_paid');
        }
        if (grand <= 0) {
          throw new ValidationError('Invoice Grand Total must be greater than zero before marking Paid.');
        }
        if (!Number.isFinite(initialPayment.amount) || initialPayment.amount < grand - 0.01) {
          throw new ValidationError(
            'Full invoice amount must be recorded as received before marking the invoice Paid.'
          );
        }
      } else if (initialPayment.paymentStatus === 'PARTIALLY_PAID') {
        if (!isAdmin && !user.permissions.includes('payments:partial')) {
          throw new ForbiddenError('Missing required permission: payments:partial');
        }
        if (!Number.isFinite(initialPayment.amount) || initialPayment.amount <= 0 || initialPayment.amount >= grand) {
          throw new ValidationError('Partial payment amount must be greater than zero and less than Grand Total.');
        }
      }
    }

    if (isTourOperator) {
      await ensureTourOperatorSequence(prisma);
    }

    let txResult: { invoiceNumber: string; alreadyFinalized?: boolean; existingInvoiceId?: string };
    try {
      txResult = await prisma.$transaction(async (tx) => {
        if (cleanIdempotencyKey) {
          const existingByKeyTx = await tx.invoice.findUnique({
            where: { finalizationIdempotencyKey: cleanIdempotencyKey },
            select: { id: true, invoiceNumber: true, createdById: true },
          });
          if (existingByKeyTx) {
            if (!user.permissions.includes('invoices:read_all') && existingByKeyTx.createdById !== user.id) {
              throw new ForbiddenError('Cannot finalize another user invoice');
            }
            return {
              invoiceNumber: existingByKeyTx.invoiceNumber || '',
              alreadyFinalized: true,
              existingInvoiceId: existingByKeyTx.id,
            };
          }
        }

        const lockedRows = await tx.$queryRaw<
          Array<{ id: string; document_status: string; invoice_number: string | null; finalization_idempotency_key: string | null }>
        >`SELECT id, document_status, invoice_number, finalization_idempotency_key FROM invoices WHERE id = ${draft.id}::uuid FOR UPDATE`;

        const locked = lockedRows[0];
        if (!locked) throw new NotFoundError('Invoice not found');
        if (locked.document_status !== 'DRAFT') {
          if (cleanIdempotencyKey && locked.finalization_idempotency_key === cleanIdempotencyKey) {
            return { invoiceNumber: locked.invoice_number || '', alreadyFinalized: true };
          }
          throw new ConflictError('Invoice is already finalized or cancelled', 'ALREADY_FINALIZED');
        }

        type SeqRow = {
          id: string;
          prefix: string;
          suffix: string;
          financial_year: string;
          next_number: number;
          digit_count: number;
        };

        // Prefer template-specific sequence when configured (e.g. TOUR_OPERATOR_GST_V1), else DEFAULT
        let seqRows = await tx.$queryRaw<SeqRow[]>`
          SELECT id, prefix, suffix, financial_year, next_number, digit_count
          FROM invoice_sequences
          WHERE sequence_key = ${draft.template.code} AND is_active = true
          FOR UPDATE
        `;
        if (!seqRows[0]) {
          seqRows = await tx.$queryRaw<SeqRow[]>`
            SELECT id, prefix, suffix, financial_year, next_number, digit_count
            FROM invoice_sequences
            WHERE sequence_key = 'DEFAULT' AND is_active = true
            FOR UPDATE
          `;
        }

        const seq = seqRows[0];
        if (!seq) throw new ConflictError('Active invoice sequence not configured');

        let formattedNumber = '';
        if (isTourOperator) {
          const fixedPrefix = TOUR_OPERATOR_FIXED_PREFIX;
          formattedNumber = `${fixedPrefix}${normalizedCustomCode}`;
          const existingWithNumber = await tx.invoice.findUnique({
            where: { invoiceNumber: formattedNumber },
            select: { id: true, finalizationIdempotencyKey: true, createdById: true },
          });
          if (existingWithNumber) {
            if (cleanIdempotencyKey && existingWithNumber.finalizationIdempotencyKey === cleanIdempotencyKey) {
              if (!user.permissions.includes('invoices:read_all') && existingWithNumber.createdById !== user.id) {
                throw new ForbiddenError('Cannot finalize another user invoice');
              }
              return {
                invoiceNumber: formattedNumber,
                alreadyFinalized: true,
                existingInvoiceId: existingWithNumber.id,
              };
            }
            throw new ConflictError(
              `Invoice number ${formattedNumber} already exists. Please choose a different 3-character Custom Invoice Code.`,
              'DUPLICATE_INVOICE_NUMBER'
            );
          }
        } else {
          const formatSeq = (num: number) => {
            const seqStr = seq.digit_count > 1 ? String(num).padStart(seq.digit_count, '0') : String(num);
            return seq.financial_year
              ? `${seq.prefix}${seq.financial_year}/${seqStr}${seq.suffix}`
              : `${seq.prefix}${seqStr}${seq.suffix}`;
          };

          let candidateNum = seq.next_number;
          formattedNumber = formatSeq(candidateNum);
          while (await tx.invoice.findUnique({ where: { invoiceNumber: formattedNumber }, select: { id: true } })) {
            candidateNum += 1;
            formattedNumber = formatSeq(candidateNum);
          }

          await tx.$executeRaw`UPDATE invoice_sequences SET next_number = ${candidateNum + 1} WHERE id = ${seq.id}::uuid`;
        }

        const nextDynamicValues = isTourOperator
          ? { ...dynamicRaw, __customInvoiceCode: normalizedCustomCode }
          : dynamicRaw;

        const now = new Date();
        const existingConfirmed = await tx.payment.findMany({
          where: { invoiceId: draft.id, status: 'COMPLETED' },
          select: { amount: true },
        });
        let confirmedPaid = Math.round(existingConfirmed.reduce((s, p) => s + Number(p.amount), 0) * 100) / 100;

        if (initialPayment && initialPayment.paymentStatus !== 'UNPAID') {
          const paymentAmount =
            initialPayment.paymentStatus === 'PAID'
              ? Math.max(0, Math.round((grand - confirmedPaid) * 100) / 100)
              : Math.round(initialPayment.amount * 100) / 100;
          if (paymentAmount > 0) {
            const paymentNumber = await generateUniquePaymentNumber(tx);
            await tx.payment.create({
              data: {
                invoiceId: draft.id,
                paymentNumber,
                paymentDate: new Date(initialPayment.paymentDate || draft.invoiceDate),
                amount: paymentAmount,
                paymentMethod: initialPayment.paymentMethod || 'UPI',
                transactionReference: initialPayment.transactionReference?.trim() || null,
                notes: 'Recorded at invoice issuance',
                status: 'COMPLETED',
                recordedById: user.id,
              },
            });
          }
          const updatedPayments = await tx.payment.findMany({
            where: { invoiceId: draft.id, status: 'COMPLETED' },
            select: { amount: true },
          });
          confirmedPaid = Math.round(updatedPayments.reduce((s, p) => s + Number(p.amount), 0) * 100) / 100;
        }

        if (initialPayment?.paymentStatus === 'PAID' && (grand <= 0 || confirmedPaid < grand - 0.01)) {
          throw new ValidationError('Confirmed payment records do not cover the full Grand Total.');
        }

        const outstanding = Math.max(0, Math.round((grand - confirmedPaid) * 100) / 100);
        const resolvedPaymentStatus =
          confirmedPaid >= grand - 0.01 && grand > 0 ? 'PAID' : confirmedPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';

        await tx.invoice.update({
          where: { id: draft.id },
          data: {
            invoiceNumber: formattedNumber,
            ...(cleanIdempotencyKey ? { finalizationIdempotencyKey: cleanIdempotencyKey } : {}),
            sequenceId: seq.id,
            documentStatus: 'ISSUED',
            paymentStatus: resolvedPaymentStatus,
            subtotalAmount: Number(calc.breakdown.subtotalAmount),
            discountAmount: Number(calc.breakdown.discountAmount),
            taxableAmount: Number(calc.breakdown.taxableAmount),
            cgstAmount: Number(calc.breakdown.cgstAmount),
            sgstAmount: Number(calc.breakdown.sgstAmount),
            igstAmount: Number(calc.breakdown.igstAmount),
            utgstAmount: Number(calc.breakdown.utgstAmount),
            additionalCharges: Number(calc.breakdown.additionalCharges),
            roundingAdjustment: Number(calc.breakdown.roundingAdjustment),
            grandTotal: grand,
            paidAmount: confirmedPaid,
            outstandingAmount: outstanding,
            dynamicFieldValues: nextDynamicValues as Prisma.InputJsonValue,
            finalizedAt: now,
            issuedAt: now,
          },
        });

        await tx.invoiceSnapshot.create({
          data: {
            invoiceId: draft.id,
            snapshotVersion: 1,
            companySnapshot: company as unknown as Prisma.InputJsonValue,
            customerSnapshot: {
              id: draftCustomer.id,
              customerCode: draftCustomer.customerCode || 'WALKIN',
              name: draftCustomer.name,
              email: draftCustomer.email,
              mobileNumber: draftCustomer.mobileNumber,
              gstin: draftCustomer.gstin,
              pan: draftCustomer.pan,
              billingAddress: draftCustomer.billingAddress,
              shippingAddress: draftCustomer.shippingAddress,
              stateCode: draftCustomer.stateCode,
              stateName: draftCustomer.stateName,
              pinCode: draftCustomer.pinCode,
            } as Prisma.InputJsonValue,
            templateVersionSnapshot: {
              id: draft.templateVersion.id,
              versionNumber: draft.templateVersion.versionNumber,
              paperSize: draft.template.paperSize,
              accentColor: draft.template.accentColor,
              supportsGst: draft.template.supportsGst,
              layoutConfig: draft.templateVersion.layoutConfig,
            } as Prisma.InputJsonValue,
            calculationBreakdown: calc.breakdown as unknown as Prisma.InputJsonValue,
            renderedPayload: {
              dynamicFieldValues: nextDynamicValues,
              items: calc.items,
            } as unknown as Prisma.InputJsonValue,
            amountInWords: calc.breakdown.amountInWords,
          },
        });

        await auditService.record(
          {
            actorUserId: user.id,
            action: 'INVOICE_FINALIZED',
            entityType: 'INVOICE',
            entityId: draft.id,
            summary: `Finalized & issued invoice ${formattedNumber} (₹${calc.breakdown.grandTotal}, ${resolvedPaymentStatus})`,
            beforeState: { documentStatus: 'DRAFT' },
            afterState: {
              documentStatus: 'ISSUED',
              paymentStatus: resolvedPaymentStatus,
              invoiceNumber: formattedNumber,
              grandTotal: calc.breakdown.grandTotal,
            },
          },
          tx
        );

        return { invoiceNumber: formattedNumber };
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        if (cleanIdempotencyKey) {
          const winner = await prisma.invoice.findUnique({
            where: { finalizationIdempotencyKey: cleanIdempotencyKey },
            select: { id: true, createdById: true },
          });
          if (winner && (user.permissions.includes('invoices:read_all') || winner.createdById === user.id)) {
            return this.getById(winner.id, user);
          }
        }
        throw new ConflictError(
          `Invoice number ${TOUR_OPERATOR_FIXED_PREFIX}${normalizedCustomCode} already exists. Please choose a different 3-character Custom Invoice Code.`,
          'DUPLICATE_INVOICE_NUMBER'
        );
      }
      throw err;
    }

    if (!txResult.alreadyFinalized) {
      await notificationService
        .emitToRoleCodes(['COMPANY_ADMIN', 'ACCOUNTS_MANAGER'], {
          eventType: 'INVOICE_ISSUED',
          title: 'Invoice Issued',
          message: `${txResult.invoiceNumber} issued for ${draftCustomer.name} (${draft.currencyCode} ${calc.breakdown.grandTotal}).`,
          linkTo: `/invoices/${draft.id}/preview`,
        })
        .catch(() => {});
    }

    return this.getById(txResult.existingInvoiceId || draft.id, user);
  },

  async saveAndFinalize(
    input: SaveInvoiceInput & {
      customInvoiceCode?: string;
      idempotencyKey?: string;
      initialPayment?: {
        paymentStatus: 'UNPAID' | 'PAID' | 'PARTIALLY_PAID';
        amount: number;
        paymentMethod: string;
        transactionReference?: string;
        paymentDate?: string;
      };
    },
    user: AuthUserContext
  ) {
    const prisma = await getPrisma();
    const cleanIdempotencyKey = input.idempotencyKey?.trim() || undefined;

    if (cleanIdempotencyKey) {
      const existingByKey = await prisma.invoice.findUnique({
        where: { finalizationIdempotencyKey: cleanIdempotencyKey },
        select: { id: true, createdById: true },
      });
      if (existingByKey) {
        if (!user.permissions.includes('invoices:read_all') && existingByKey.createdById !== user.id) {
          throw new ForbiddenError('Cannot finalize another user invoice');
        }
        return this.getById(existingByKey.id, user);
      }
    }

    const tmpl = await prisma.template.findFirst({
      where: { id: input.templateId, deletedAt: null },
    });
    if (!tmpl) throw new NotFoundError('Template not found');

    const isTourOperator = tmpl.code === TOUR_OPERATOR_SEQUENCE_KEY;
    if (isTourOperator && (!input.initialPayment || input.initialPayment.paymentStatus !== 'PAID')) {
      throw new ValidationError(
        'Tour Operator GST Tax Invoice requires confirmed full Paid settlement before finalization.'
      );
    }

    const saved = await this.saveDraft(input, user);
    const finalized = await this.finalize(
      saved.id,
      user,
      input.initialPayment,
      input.customInvoiceCode,
      cleanIdempotencyKey
    );

    // Clean up any orphan unfinalized draft created by a losing concurrent idempotent request
    if (!input.id && finalized.id !== saved.id) {
      await prisma.invoice.deleteMany({
        where: { id: saved.id, documentStatus: 'DRAFT', invoiceNumber: null },
      }).catch(() => {});
    }

    return finalized;
  },

  async cancel(id: string, reason: string, user: AuthUserContext) {
    const prisma = await getPrisma();
    const inv = await prisma.invoice.findUnique({ where: { id } });
    if (!inv) throw new NotFoundError('Invoice not found');
    if (inv.documentStatus === 'CANCELLED') throw new ConflictError('Invoice is already cancelled');

    await prisma.invoice.update({
      where: { id },
      data: {
        documentStatus: 'CANCELLED',
        cancelledAt: new Date(),
        cancelReason: reason,
      },
    });

    await auditService.record({
      actorUserId: user.id,
      action: 'INVOICE_CANCELLED',
      entityType: 'INVOICE',
      entityId: id,
      summary: `Cancelled ${inv.invoiceNumber || id}: ${reason}`,
      beforeState: { documentStatus: inv.documentStatus },
      afterState: { documentStatus: 'CANCELLED', cancelReason: reason },
    });

    return this.getById(id, user);
  },

  async bulkDeleteDrafts(ids: string[], user: AuthUserContext) {
    if (!user.permissions.includes('invoices:delete_draft')) {
      throw new ForbiddenError('Missing required permission: invoices:delete_draft');
    }
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) {
      throw new ValidationError('At least one invoice ID is required');
    }

    const prisma = await getPrisma();
    const canReadAll = user.permissions.includes('invoices:read_all');

    const { deletedSummaries, deletedIds, skipped, removedFiles } = await prisma.$transaction(async (tx) => {
      const found = await tx.invoice.findMany({
        where: { id: { in: uniqueIds } },
        select: {
          id: true,
          invoiceNumber: true,
          documentStatus: true,
          createdById: true,
          grandTotal: true,
          invoiceDate: true,
          latestPdfFileId: true,
          customCustomer: true,
          customer: { select: { name: true } },
          _count: { select: { payments: true, creditDebitNotes: true } },
        },
      });
      const foundMap = new Map(found.map((inv) => [inv.id, inv]));
      const snapshots = await tx.invoiceSnapshot.findMany({
        where: { invoiceId: { in: uniqueIds } },
        select: { invoiceId: true },
      });
      const snapshotSet = new Set(snapshots.map((s) => s.invoiceId));

      const eligible: typeof found = [];
      const skippedRows: Array<{ id: string; invoiceNumber: string | null; documentStatus: string; reason: string }> = [];

      for (const id of uniqueIds) {
        const inv = foundMap.get(id);
        if (!inv) {
          skippedRows.push({ id, invoiceNumber: null, documentStatus: 'UNKNOWN', reason: 'Invoice not found' });
          continue;
        }
        if (!canReadAll && inv.createdById !== user.id) {
          skippedRows.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            documentStatus: inv.documentStatus,
            reason: 'You do not have permission to delete another user draft',
          });
          continue;
        }
        if (inv.documentStatus !== 'DRAFT' || Boolean(inv.invoiceNumber)) {
          skippedRows.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            documentStatus: inv.documentStatus,
            reason: 'Only unissued draft invoices can be permanently deleted; use Void / Cancel for issued invoices',
          });
          continue;
        }
        if (inv._count.payments > 0) {
          skippedRows.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            documentStatus: inv.documentStatus,
            reason: 'Draft has linked payment records and cannot be deleted',
          });
          continue;
        }
        if (inv._count.creditDebitNotes > 0) {
          skippedRows.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            documentStatus: inv.documentStatus,
            reason: 'Draft has linked credit/debit notes and cannot be deleted',
          });
          continue;
        }
        if (snapshotSet.has(inv.id)) {
          skippedRows.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            documentStatus: inv.documentStatus,
            reason: 'Invoice has an immutable snapshot and cannot be deleted',
          });
          continue;
        }
        eligible.push(inv);
      }

      if (eligible.length === 0) {
        const firstReason = skippedRows[0]?.reason || 'No eligible draft invoices found for deletion.';
        throw new ConflictError(firstReason, 'NO_ELIGIBLE_DRAFTS');
      }

      const eligibleIds = eligible.map((e) => e.id);
      const explicitFileIds = eligible
        .map((e) => e.latestPdfFileId)
        .filter((fid): fid is string => Boolean(fid));

      const filesToRemove = await tx.storedFile.findMany({
        where: {
          OR: [
            { entityType: 'INVOICE', entityId: { in: eligibleIds } },
            ...(explicitFileIds.length > 0 ? [{ id: { in: explicitFileIds } }] : []),
          ],
        },
        select: { id: true, storageProvider: true, storageKey: true },
      });

      if (filesToRemove.length > 0) {
        await tx.storedFile.deleteMany({
          where: { id: { in: filesToRemove.map((f) => f.id) } },
        });
      }

      const draftLinks = eligibleIds.flatMap((eid) => [
        `/invoices/${eid}/edit`,
        `/invoices/${eid}/preview`,
      ]);
      await tx.notification.deleteMany({
        where: { linkTo: { in: draftLinks } },
      });

      await tx.invoiceItem.deleteMany({
        where: { invoiceId: { in: eligibleIds } },
      });

      await tx.invoice.deleteMany({
        where: { id: { in: eligibleIds }, documentStatus: 'DRAFT' },
      });

      const summaries = eligible.map((e) => ({
        id: e.id,
        customerName:
          e.customer?.name ||
          ((e.customCustomer as Record<string, unknown> | null)?.name as string | undefined) ||
          'Walk-in Customer',
        grandTotal: Number(e.grandTotal),
        invoiceDate: e.invoiceDate.toISOString().slice(0, 10),
      }));

      await auditService.record(
        {
          actorUserId: user.id,
          action: eligibleIds.length === 1 ? 'DRAFT_INVOICE_DELETED' : 'BULK_DRAFT_INVOICES_DELETED',
          entityType: 'INVOICE',
          entityId: eligibleIds.length === 1 ? eligibleIds[0] : undefined,
          summary: `Permanently deleted ${eligibleIds.length} draft invoice${eligibleIds.length === 1 ? '' : 's'}`,
          beforeState: { deletedDrafts: summaries },
        },
        tx
      );

      return {
        deletedSummaries: summaries,
        deletedIds: eligibleIds,
        skipped: skippedRows,
        removedFiles: filesToRemove,
      };
    });

    if (removedFiles.length > 0) {
      await Promise.allSettled(
        removedFiles.map((f) => fileService.deletePhysicalObject(f.storageProvider, f.storageKey))
      );
    }

    return {
      deletedIds,
      deletedCount: deletedIds.length,
      deletedDrafts: deletedSummaries,
      skipped,
    };
  },

  async bulkCancel(ids: string[], reason: string, user: AuthUserContext) {
    if (!user.permissions.includes('invoices:cancel')) {
      throw new ForbiddenError('Missing required permission: invoices:cancel');
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      throw new ValidationError('Cancellation / void reason must be at least 3 characters');
    }
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) {
      throw new ValidationError('At least one invoice ID is required');
    }

    const prisma = await getPrisma();
    const canReadAll = user.permissions.includes('invoices:read_all');

    return prisma.$transaction(async (tx) => {
      const found = await tx.invoice.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true, invoiceNumber: true, documentStatus: true, createdById: true },
      });
      const foundMap = new Map(found.map((inv) => [inv.id, inv]));

      const eligible: typeof found = [];
      const skipped: Array<{ id: string; invoiceNumber: string | null; documentStatus: string; reason: string }> = [];

      for (const id of uniqueIds) {
        const inv = foundMap.get(id);
        if (!inv) {
          skipped.push({ id, invoiceNumber: null, documentStatus: 'UNKNOWN', reason: 'Invoice not found' });
          continue;
        }
        if (!canReadAll && inv.createdById !== user.id) {
          skipped.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            documentStatus: inv.documentStatus,
            reason: 'You do not have permission to void another user invoice',
          });
          continue;
        }
        if (inv.documentStatus === 'CANCELLED') {
          skipped.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            documentStatus: inv.documentStatus,
            reason: 'Invoice is already cancelled',
          });
          continue;
        }
        if (inv.documentStatus === 'DRAFT') {
          skipped.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            documentStatus: inv.documentStatus,
            reason: 'Draft invoices should be deleted instead of voided',
          });
          continue;
        }
        eligible.push(inv);
      }

      if (eligible.length === 0) {
        const firstReason = skipped[0]?.reason || 'No eligible issued invoices found to void/cancel.';
        throw new ConflictError(firstReason, 'NO_ELIGIBLE_ISSUED_INVOICES');
      }

      const now = new Date();
      const eligibleIds = eligible.map((e) => e.id);
      await tx.invoice.updateMany({
        where: { id: { in: eligibleIds }, documentStatus: { notIn: ['DRAFT', 'CANCELLED'] } },
        data: {
          documentStatus: 'CANCELLED',
          cancelledAt: now,
          cancelReason: cleanReason,
        },
      });

      for (const inv of eligible) {
        await auditService.record(
          {
            actorUserId: user.id,
            action: 'INVOICE_CANCELLED',
            entityType: 'INVOICE',
            entityId: inv.id,
            summary: `Voided / cancelled ${inv.invoiceNumber || inv.id}: ${cleanReason}`,
            beforeState: { documentStatus: inv.documentStatus },
            afterState: { documentStatus: 'CANCELLED', cancelReason: cleanReason },
          },
          tx
        );
      }

      return {
        cancelledIds: eligibleIds,
        cancelledCount: eligibleIds.length,
        skipped,
      };
    });
  },

  async duplicate(id: string, user: AuthUserContext) {
    const src = await this.getById(id, user);
    return this.saveDraft(
      {
        templateId: src.templateId,
        customerId: src.customerId,
        customCustomer: src.customCustomer,
        taxType: src.taxType,
        targetInclusiveGrandTotal: src.targetInclusiveGrandTotal,
        invoiceDate: new Date().toISOString().slice(0, 10),
        dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
        placeOfSupplyCode: src.placeOfSupplyCode,
        isReverseCharge: src.isReverseCharge,
        currencyCode: src.currencyCode,
        exchangeRate: src.exchangeRate,
        invoiceDiscountType: src.invoiceDiscountType as 'NONE' | 'FIXED' | 'PERCENT',
        invoiceDiscountValue: src.invoiceDiscountValue,
        additionalCharges: src.additionalCharges,
        dynamicFieldValues: src.dynamicFieldValues,
        items: src.items.map((i) => ({
          productId: i.productId,
          itemName: i.itemName,
          description: i.description,
          hsnSac: i.hsnSac,
          quantity: i.quantity,
          unit: i.unit,
          unitPrice: i.unitPrice,
          discountType: i.discountType as 'NONE' | 'FIXED' | 'PERCENT',
          discountValue: i.discountValue,
          gstRate: i.gstRate,
          taxTreatment: i.taxTreatment as 'TAXABLE' | 'EXEMPT' | 'NIL_RATED' | 'NON_GST',
          isTaxInclusive: i.isTaxInclusive,
        })),
        notes: src.notes,
        termsAndConditions: src.termsAndConditions,
      },
      user
    );
  },

  async listCreditDebitNotes() {
    const prisma = await getPrisma();
    const rows = await prisma.creditDebitNote.findMany({
      include: { originalInvoice: true, customer: true, createdBy: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((n) => ({
      id: n.id,
      noteNumber: n.noteNumber,
      noteType: n.noteType,
      originalInvoiceId: n.originalInvoiceId,
      originalInvoiceNumber: n.originalInvoice.invoiceNumber || n.originalInvoiceId,
      customerName: n.customer.name,
      noteDate: n.noteDate.toISOString().slice(0, 10),
      reason: n.reason,
      subtotalAmount: Number(n.subtotalAmount),
      taxAmount: Number(n.taxAmount),
      totalAmount: Number(n.totalAmount),
      status: n.status,
      createdByName: n.createdBy.name,
    }));
  },

  async createCreditDebitNote(
    input: {
      noteType: 'CREDIT_NOTE' | 'DEBIT_NOTE';
      originalInvoiceId: string;
      reason: string;
      subtotalAmount: number;
      taxRate: number;
    },
    user: AuthUserContext
  ) {
    const prisma = await getPrisma();
    const inv = await prisma.invoice.findUnique({
      where: { id: input.originalInvoiceId },
      include: { customer: true },
    });
    if (!inv || inv.documentStatus !== 'ISSUED') {
      throw new ValidationError('Credit/Debit notes can only reference issued invoices');
    }
    if (!inv.customerId || !inv.customer) {
      throw new ValidationError('Credit/Debit notes require a linked customer record; save the custom customer first');
    }

    const taxAmount = Math.round(input.subtotalAmount * (input.taxRate / 100) * 100) / 100;
    const totalAmount = Math.round((input.subtotalAmount + taxAmount) * 100) / 100;
    const count = await prisma.creditDebitNote.count();
    const prefix = input.noteType === 'CREDIT_NOTE' ? 'CN' : 'DN';
    const noteNumber = `${prefix}/2026-27/${String(count + 1).padStart(4, '0')}`;

    const created = await prisma.creditDebitNote.create({
      data: {
        noteNumber,
        noteType: input.noteType,
        originalInvoiceId: inv.id,
        customerId: inv.customerId,
        noteDate: new Date(),
        reason: input.reason,
        status: 'ISSUED',
        subtotalAmount: input.subtotalAmount,
        taxRate: input.taxRate,
        taxAmount,
        totalAmount,
        createdById: user.id,
      },
    });

    await auditService.record({
      actorUserId: user.id,
      action: `${input.noteType}_ISSUED`,
      entityType: 'NOTE',
      entityId: created.id,
      summary: `Issued ${noteNumber} against ${inv.invoiceNumber}`,
    });

    return {
      id: created.id,
      noteNumber: created.noteNumber,
      noteType: created.noteType,
      originalInvoiceId: created.originalInvoiceId,
      originalInvoiceNumber: inv.invoiceNumber || inv.id,
      customerName: inv.customer.name,
      noteDate: created.noteDate.toISOString().slice(0, 10),
      reason: created.reason,
      subtotalAmount: Number(created.subtotalAmount),
      taxAmount: Number(created.taxAmount),
      totalAmount: Number(created.totalAmount),
      status: created.status,
      createdByName: user.name,
    };
  },
};
