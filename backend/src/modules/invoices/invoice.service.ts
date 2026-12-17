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
import { companyService } from '../company/company.service.js';
import { INDIAN_STATES } from '../../constants/indianStates.js';
import { dynamicFormService } from '../dynamic-forms/dynamicForm.service.js';
import { notificationService } from '../notifications/notification.service.js';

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

  const formatAddr = (addr: unknown, st: unknown, pin: unknown) => {
    const base = String(addr || '').trim();
    const state = String(st || '').trim();
    const zip = String(pin || '').trim();
    const withState = state && base && !base.toLowerCase().includes(state.toLowerCase()) ? `${base}, ${state}` : base || state;
    return zip && withState && !withState.includes(zip) ? `${withState} - ${zip}` : withState;
  };

  const customerAddress = formatAddr(resolved.billingAddress, resolved.stateName, resolved.pinCode);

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

export const invoiceService = {
  async list(
    user: AuthUserContext,
    filters: { status?: string; paymentStatus?: string; customerId?: string; search?: string }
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
      include: INVOICE_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });

    const serialized = rows.map((r) => serializeInvoice(r));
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
    const tmpl = await prisma.template.findFirst({
      where: { id: input.templateId, deletedAt: null },
    });
    if (!tmpl) throw new NotFoundError('Template not found');
    const versionId = tmpl.activeVersionId;
    if (!versionId) throw new ValidationError('Template has no active version');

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
            invoiceDate: new Date(input.invoiceDate),
            dueDate: input.dueDate ? new Date(input.dueDate) : null,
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
          invoiceDate: new Date(input.invoiceDate),
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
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

  async finalize(id: string, user: AuthUserContext) {
    const prisma = await getPrisma();
    const draft = await prisma.invoice.findUnique({
      where: { id },
      include: { template: true, templateVersion: { include: { calculations: true } }, customer: true, items: true },
    });
    if (!draft) throw new NotFoundError('Invoice not found');
    if (draft.documentStatus !== 'DRAFT') {
      throw new ConflictError('Invoice is already finalized or cancelled', 'ALREADY_FINALIZED');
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

    const assignedNumber = await prisma.$transaction(async (tx) => {
      // Concurrency-safe row lock on invoice_sequences
      const seqRows = await tx.$queryRaw<
        Array<{
          id: string;
          prefix: string;
          suffix: string;
          financial_year: string;
          next_number: number;
          digit_count: number;
        }>
      >`SELECT id, prefix, suffix, financial_year, next_number, digit_count FROM invoice_sequences WHERE sequence_key = 'DEFAULT' AND is_active = true FOR UPDATE`;

      const seq = seqRows[0];
      if (!seq) throw new ConflictError('Active invoice sequence not configured');

      const seqStr = String(seq.next_number).padStart(seq.digit_count, '0');
      const formattedNumber = `${seq.prefix}${seq.financial_year}/${seqStr}${seq.suffix}`;

      await tx.$executeRaw`UPDATE invoice_sequences SET next_number = ${seq.next_number + 1} WHERE id = ${seq.id}::uuid`;

      const now = new Date();
      const grand = Number(calc.breakdown.grandTotal);
      const paid = Number(draft.paidAmount);
      const outstanding = Math.max(0, grand - paid);

      await tx.invoice.update({
        where: { id: draft.id },
        data: {
          invoiceNumber: formattedNumber,
          sequenceId: seq.id,
          documentStatus: 'ISSUED',
          paymentStatus: paid >= grand ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID',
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
          outstandingAmount: outstanding,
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
            dynamicFieldValues: draft.dynamicFieldValues,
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
          summary: `Finalized & issued invoice ${formattedNumber} (₹${calc.breakdown.grandTotal})`,
          beforeState: { documentStatus: 'DRAFT' },
          afterState: { documentStatus: 'ISSUED', invoiceNumber: formattedNumber, grandTotal: calc.breakdown.grandTotal },
        },
        tx
      );

      return formattedNumber;
    });

    await notificationService.emitToRoleCodes(['COMPANY_ADMIN', 'ACCOUNTS_MANAGER'], {
      eventType: 'INVOICE_ISSUED',
      title: 'Invoice Issued',
      message: `${assignedNumber} issued for ${draftCustomer.name} (${draft.currencyCode} ${calc.breakdown.grandTotal}).`,
      linkTo: `/invoices/${draft.id}/preview`,
    });

    return this.getById(draft.id, user);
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
