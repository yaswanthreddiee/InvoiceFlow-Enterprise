import { env } from '@/config/env';
import type {
  CreditDebitNote,
  Customer,
  CustomCustomerInput,
  DiscountType,
  InvoiceRecord,
  TransactionTaxType,
  UserProfile,
} from '@/types';
import { formatCompanyAddressLine } from '@/shared/components/InvoiceHeader';
import { validateDynamicFormValues } from '@/utils/dynamicZodSchema';
import { validateTourOperatorBookingDates } from '@/utils/dateOnly';
import { calculateInvoicePreview, type LineItemInput } from '@/utils/safeFormulaEvaluator';
import { ApiError, httpClient } from './apiClient';
import { appendMockAudit, getMockDb, saveMockDb } from './mockDb';

export interface SaveInvoicePayload {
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
}

export const invoiceService = {
  async listInvoices(currentUser: UserProfile): Promise<InvoiceRecord[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: InvoiceRecord[] }>('/invoices');
      return res.data.data;
    }
    const db = getMockDb();
    if (currentUser.permissions.includes('invoices:read_all')) {
      return db.invoices;
    }
    return db.invoices.filter((inv) => inv.createdById === currentUser.id);
  },

  async getInvoiceById(id: string, currentUser: UserProfile): Promise<InvoiceRecord> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: InvoiceRecord }>(`/invoices/${id}`);
      return res.data.data;
    }
    const db = getMockDb();
    const inv = db.invoices.find((i) => i.id === id);
    if (!inv) throw new ApiError('Invoice not found', 404);
    if (!currentUser.permissions.includes('invoices:read_all') && inv.createdById !== currentUser.id) {
      throw new ApiError('You do not have permission to view this invoice', 403, 'FORBIDDEN');
    }
    return inv;
  },

  async saveDraft(payload: SaveInvoicePayload, actor: UserProfile): Promise<InvoiceRecord> {
    if (!env.useMockApi) {
      const url = payload.id ? `/invoices/${payload.id}` : '/invoices';
      const method = payload.id ? httpClient.put : httpClient.post;
      const res = await method<{ data: InvoiceRecord }>(url, payload);
      return res.data.data;
    }

    const db = getMockDb();
    const tmpl = db.templates.find((t) => t.id === payload.templateId);
    if (!tmpl) throw new ApiError('Template not found', 404);
    if (tmpl.code === 'TOUR_OPERATOR_GST_V1') {
      const dateErrs = validateTourOperatorBookingDates({
        invoiceDate: payload.invoiceDate,
        dynamicValues: payload.dynamicFieldValues || {},
      });
      const firstDateErr = Object.values(dateErrs)[0];
      if (firstDateErr) throw new ApiError(firstDateErr, 422, 'VALIDATION_ERROR');
    }
    let customer = payload.customerId ? db.customers.find((c) => c.id === payload.customerId) : undefined;
    if (payload.customerId && !customer) throw new ApiError('Please select a valid customer', 422);
    if (!customer && !payload.customCustomer?.name?.trim()) {
      throw new ApiError('Please select a customer or enter a custom customer name', 422);
    }

    if (!customer && payload.saveAsCustomer && payload.customCustomer?.name?.trim()) {
      const custName = payload.customCustomer.name.trim();
      const dup = db.customers.find(
        (c) =>
          (payload.customCustomer?.gstin && c.gstin?.toLowerCase() === payload.customCustomer.gstin.toLowerCase()) ||
          (c.name.toLowerCase() === custName.toLowerCase() &&
            ((payload.customCustomer?.mobileNumber && c.mobileNumber === payload.customCustomer.mobileNumber) ||
              (payload.customCustomer?.email && c.email?.toLowerCase() === payload.customCustomer.email.toLowerCase())))
      );
      if (dup) {
        customer = dup;
      } else {
        const createdCustomer: Customer = {
          id: `cust-${Date.now()}`,
          customerCode: `CUST-${String(db.customers.length + 1).padStart(4, '0')}`,
          customerType: payload.customCustomer.gstin ? 'B2B' : 'B2C',
          name: custName,
          email: payload.customCustomer.email || '',
          mobileNumber: payload.customCustomer.mobileNumber || 'N/A',
          gstin: payload.customCustomer.gstin || '',
          billingAddress: payload.customCustomer.billingAddress || '',
          stateCode: payload.placeOfSupplyCode || db.company.stateCode,
          stateName: payload.customCustomer.stateName || '',
          pinCode: payload.customCustomer.pinCode || '',
          isArchived: false,
          totalInvoiced: 0,
          outstandingBalance: 0,
          createdAt: new Date().toISOString(),
        };
        db.customers.unshift(createdCustomer);
        customer = createdCustomer;
      }
    }

    const calc = calculateInvoicePreview({
      companyStateCode: db.company.stateCode,
      placeOfSupplyCode: payload.placeOfSupplyCode,
      taxType: payload.taxType,
      targetInclusiveGrandTotal: payload.targetInclusiveGrandTotal,
      currencyCode: payload.currencyCode,
      isReverseCharge: payload.isReverseCharge,
      supportsGst: tmpl.supportsGst,
      invoiceDiscountType: payload.invoiceDiscountType,
      invoiceDiscountValue: payload.invoiceDiscountValue,
      additionalCharges: payload.additionalCharges,
      roundingMode: db.company.invoiceDefaults.roundingMode,
      items: payload.items,
    });
    if (calc.validationError) {
      throw new ApiError(calc.validationError, 422);
    }

    const custName = customer?.name || payload.customCustomer?.name?.trim() || 'Walk-in Customer';
    const custId = customer?.id ?? null;
    const custAddress = customer
      ? formatCompanyAddressLine(customer.billingAddress, customer.stateName, customer.pinCode)
      : formatCompanyAddressLine(
          payload.customCustomer?.billingAddress,
          payload.customCustomer?.stateName,
          payload.customCustomer?.pinCode,
          payload.customCustomer?.city
        );
    const custPhone = customer?.mobileNumber || payload.customCustomer?.mobileNumber || '';
    const custEmail = customer?.email || payload.customCustomer?.email || '';
    const custGstin = customer?.gstin || payload.customCustomer?.gstin || undefined;
    const custStateCode = customer?.stateCode || payload.customCustomer?.stateCode || payload.placeOfSupplyCode;

    const now = new Date().toISOString();

    if (payload.id) {
      const idx = db.invoices.findIndex((i) => i.id === payload.id);
      if (idx === -1) throw new ApiError('Invoice not found', 404);
      const existing = db.invoices[idx];
      if (existing.documentStatus !== 'DRAFT') {
        throw new ApiError('Finalized or issued invoices cannot be silently edited. Issue a Credit/Debit Note or cancel instead.', 409, 'IMMUTABLE_INVOICE');
      }
      const updated: InvoiceRecord = {
        ...existing,
        customerId: custId,
        customCustomer: custId ? null : (payload.customCustomer ?? null),
        customerName: custName,
        customerAddress: custAddress,
        customerPhone: custPhone,
        customerEmail: custEmail,
        customerGstin: custGstin,
        customerStateCode: custStateCode,
        invoiceDate: payload.invoiceDate,
        dueDate: payload.dueDate,
        placeOfSupplyCode: payload.placeOfSupplyCode,
        taxType: payload.taxType,
        targetInclusiveGrandTotal: payload.targetInclusiveGrandTotal ?? null,
        isReverseCharge: payload.isReverseCharge,
        currencyCode: payload.currencyCode,
        exchangeRate: payload.exchangeRate,
        invoiceDiscountType: payload.invoiceDiscountType,
        invoiceDiscountValue: payload.invoiceDiscountValue,
        additionalCharges: payload.additionalCharges,
        dynamicFieldValues: payload.dynamicFieldValues,
        items: calc.items,
        breakdown: calc.breakdown,
        outstandingAmount: Number(calc.breakdown.grandTotal) - existing.paidAmount,
        notes: payload.notes,
        termsAndConditions: payload.termsAndConditions,
        updatedAt: now,
        activities: [
          ...existing.activities,
          { id: `act-${Date.now()}`, action: 'DRAFT_UPDATED', actorName: actor.name, timestamp: now, details: 'Updated draft invoice' },
        ],
      };
      db.invoices[idx] = updated;
      saveMockDb(db);
      return updated;
    }

    const created: InvoiceRecord = {
      id: `inv-${Date.now()}`,
      invoiceNumber: null,
      templateId: tmpl.id,
      templateName: tmpl.name,
      templateVersionNumber: tmpl.versionNumber,
      customerId: custId,
      customCustomer: custId ? null : (payload.customCustomer ?? null),
      customerName: custName,
      customerAddress: custAddress,
      customerPhone: custPhone,
      customerEmail: custEmail,
      customerGstin: custGstin,
      customerStateCode: custStateCode,
      createdById: actor.id,
      createdByName: actor.name,
      documentStatus: 'DRAFT',
      paymentStatus: 'UNPAID',
      invoiceDate: payload.invoiceDate,
      dueDate: payload.dueDate,
      placeOfSupplyCode: payload.placeOfSupplyCode,
      taxType: payload.taxType,
      targetInclusiveGrandTotal: payload.targetInclusiveGrandTotal ?? null,
      isReverseCharge: payload.isReverseCharge,
      currencyCode: payload.currencyCode,
      exchangeRate: payload.exchangeRate,
      invoiceDiscountType: payload.invoiceDiscountType,
      invoiceDiscountValue: payload.invoiceDiscountValue,
      additionalCharges: payload.additionalCharges,
      dynamicFieldValues: payload.dynamicFieldValues,
      items: calc.items,
      breakdown: calc.breakdown,
      paidAmount: 0,
      outstandingAmount: Number(calc.breakdown.grandTotal),
      notes: payload.notes,
      termsAndConditions: payload.termsAndConditions,
      createdAt: now,
      updatedAt: now,
      activities: [
        { id: `act-${Date.now()}`, action: 'DRAFT_SAVED', actorName: actor.name, timestamp: now, details: `Created draft using ${tmpl.name}` },
      ],
    };
    db.invoices.unshift(created);
    appendMockAudit(db, actor, 'INVOICE_DRAFT_CREATED', 'INVOICE', created.id, `Created draft invoice for ${custName}`);
    saveMockDb(db);
    return created;
  },

  async saveAndFinalize(
    payload: SaveInvoicePayload & {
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
    actor: UserProfile
  ): Promise<InvoiceRecord> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: InvoiceRecord }>(
        '/invoices/save-and-finalize',
        payload,
        payload.idempotencyKey
          ? { headers: { 'X-Idempotency-Key': payload.idempotencyKey } }
          : undefined
      );
      return res.data.data;
    }

    const db = getMockDb();
    if (payload.idempotencyKey) {
      const dup = db.invoices.find(
        (i) => (i.dynamicFieldValues as Record<string, unknown>)?._idempotencyKey === payload.idempotencyKey
      );
      if (dup && dup.documentStatus !== 'DRAFT') {
        return dup;
      }
    }

    const saved = await this.saveDraft(
      {
        ...payload,
        dynamicFieldValues: {
          ...payload.dynamicFieldValues,
          ...(payload.idempotencyKey ? { _idempotencyKey: payload.idempotencyKey } : {}),
        },
      },
      actor
    );
    return this.finalizeInvoice(saved.id, actor, {
      paymentStatus: payload.initialPayment?.paymentStatus ?? 'UNPAID',
      amount: payload.initialPayment?.amount ?? 0,
      paymentMethod: payload.initialPayment?.paymentMethod ?? 'UPI',
      transactionReference: payload.initialPayment?.transactionReference,
      paymentDate: payload.initialPayment?.paymentDate,
      customInvoiceCode: payload.customInvoiceCode,
    });
  },

  async finalizeInvoice(
    id: string,
    actor: UserProfile,
    initialPayment?: {
      paymentStatus: 'UNPAID' | 'PAID' | 'PARTIALLY_PAID';
      amount: number;
      paymentMethod: string;
      transactionReference?: string;
      paymentDate?: string;
      customInvoiceCode?: string;
    },
    idempotencyKey?: string
  ): Promise<InvoiceRecord> {
    if (!env.useMockApi) {
      const body =
        initialPayment || idempotencyKey
          ? {
              ...(initialPayment
                ? {
                    initialPayment: {
                      paymentStatus: initialPayment.paymentStatus,
                      amount: initialPayment.amount,
                      paymentMethod: initialPayment.paymentMethod,
                      transactionReference: initialPayment.transactionReference,
                      paymentDate: initialPayment.paymentDate,
                    },
                    ...(initialPayment.customInvoiceCode !== undefined
                      ? { customInvoiceCode: initialPayment.customInvoiceCode }
                      : {}),
                  }
                : {}),
              ...(idempotencyKey ? { idempotencyKey } : {}),
            }
          : undefined;
      const res = await httpClient.post<{ data: InvoiceRecord }>(
        `/invoices/${id}/finalize`,
        body,
        idempotencyKey ? { headers: { 'X-Idempotency-Key': idempotencyKey } } : undefined
      );
      return res.data.data;
    }

    const db = getMockDb();
    const idx = db.invoices.findIndex((i) => i.id === id);
    if (idx === -1) throw new ApiError('Invoice not found', 404);
    const inv = db.invoices[idx];
    if (inv.documentStatus !== 'DRAFT') {
      if (
        idempotencyKey &&
        (inv.dynamicFieldValues as Record<string, unknown>)?._idempotencyKey === idempotencyKey
      ) {
        return inv;
      }
      throw new ApiError('Invoice is already finalized or cancelled', 409);
    }

    const tmpl = db.templates.find((t) => t.id === inv.templateId);
    if (tmpl) {
      const errs = validateDynamicFormValues(tmpl.fields, inv.dynamicFieldValues, 'FINAL');
      const tourDateErrs =
        tmpl.code === 'TOUR_OPERATOR_GST_V1'
          ? validateTourOperatorBookingDates({
              invoiceDate: inv.invoiceDate,
              dynamicValues: inv.dynamicFieldValues || {},
            })
          : {};
      const firstErr = Object.values({ ...errs, ...tourDateErrs })[0];
      if (firstErr) {
        throw new ApiError(firstErr, 422, 'VALIDATION_ERROR');
      }
    }
    if (inv.items.length === 0) {
      throw new ApiError('At least one line item is required to finalize an invoice', 422);
    }

    let assignedNumber = '';
    if (tmpl?.code === 'TOUR_OPERATOR_GST_V1') {
      const rawCode =
        initialPayment?.customInvoiceCode ??
        String(inv.dynamicFieldValues?.__customInvoiceCode ?? '');
      const cleanCode = rawCode.trim().toUpperCase();
      if (!/^[A-Z0-9]{3}$/.test(cleanCode)) {
        throw new ApiError(
          'Custom Invoice Code (3 Characters) is required and must be exactly 3 characters (A-Z, 0-9).',
          422,
          'VALIDATION_ERROR'
        );
      }
      assignedNumber = `INV-VIS-876${cleanCode}`;
      if (db.invoices.some((other) => other.id !== inv.id && other.invoiceNumber === assignedNumber)) {
        throw new ApiError(
          `Invoice number ${assignedNumber} already exists. Choose a different 3-character code.`,
          409,
          'DUPLICATE_INVOICE_NUMBER'
        );
      }
    } else {
      const cfg = db.company.numberingConfig;
      const seqStr = String(cfg.nextNumber).padStart(cfg.digitCount, '0');
      const fy = '2026-27';
      assignedNumber = `${cfg.prefix}${fy}/${seqStr}${cfg.suffix}`;
      cfg.nextNumber += 1;
    }

    const now = new Date().toISOString();
    const grand = Number(inv.breakdown.grandTotal);
    let paidAmount = inv.paidAmount;
    if (initialPayment && initialPayment.paymentStatus === 'PAID') {
      if (grand <= 0 || initialPayment.amount < grand - 0.01) {
        throw new ApiError('Full invoice amount must be recorded as received before marking Paid.', 422);
      }
      paidAmount = grand;
      db.payments.unshift({
        id: `pay-${Date.now()}`,
        paymentNumber: `PAY/2026-27/${String(db.payments.length + 1).padStart(4, '0')}`,
        invoiceId: inv.id,
        invoiceNumber: assignedNumber,
        customerName: inv.customerName,
        paymentDate: initialPayment.paymentDate || inv.invoiceDate,
        amount: grand,
        paymentMethod: (initialPayment.paymentMethod || 'UPI') as InvoiceRecord['latestPaymentMethod'] & string,
        transactionReference: initialPayment.transactionReference || '',
        recordedByName: actor.name,
        createdAt: now,
      });
    } else if (initialPayment && initialPayment.paymentStatus === 'PARTIALLY_PAID' && initialPayment.amount > 0) {
      paidAmount = Math.min(grand, initialPayment.amount);
      db.payments.unshift({
        id: `pay-${Date.now()}`,
        paymentNumber: `PAY/2026-27/${String(db.payments.length + 1).padStart(4, '0')}`,
        invoiceId: inv.id,
        invoiceNumber: assignedNumber,
        customerName: inv.customerName,
        paymentDate: initialPayment.paymentDate || inv.invoiceDate,
        amount: paidAmount,
        paymentMethod: (initialPayment.paymentMethod || 'UPI') as InvoiceRecord['latestPaymentMethod'] & string,
        transactionReference: initialPayment.transactionReference || '',
        recordedByName: actor.name,
        createdAt: now,
      });
    }

    const updated: InvoiceRecord = {
      ...inv,
      invoiceNumber: assignedNumber,
      documentStatus: 'ISSUED',
      paidAmount,
      paymentStatus: paidAmount >= grand - 0.01 && grand > 0 ? 'PAID' : paidAmount > 0 ? 'PARTIALLY_PAID' : 'UNPAID',
      outstandingAmount: Math.max(0, Math.round((grand - paidAmount) * 100) / 100),
      latestPaymentMethod:
        paidAmount > 0 && initialPayment?.paymentMethod
          ? (initialPayment.paymentMethod as InvoiceRecord['latestPaymentMethod'])
          : inv.latestPaymentMethod,
      finalizedAt: now,
      issuedAt: now,
      updatedAt: now,
      activities: [
        ...inv.activities,
        { id: `act-${Date.now()}`, action: 'INVOICE_ISSUED', actorName: actor.name, timestamp: now, details: `Finalized & assigned number ${assignedNumber}` },
      ],
    };

    db.invoices[idx] = updated;
    const cust = db.customers.find((c) => c.id === inv.customerId);
    if (cust) {
      cust.totalInvoiced += grand;
      cust.outstandingBalance += updated.outstandingAmount;
    }
    appendMockAudit(db, actor, 'INVOICE_FINALIZED', 'INVOICE', updated.id, `Finalized and issued ${assignedNumber} (${inv.breakdown.grandTotal})`);
    saveMockDb(db);
    return updated;
  },

  async cancelInvoice(id: string, reason: string, actor: UserProfile): Promise<InvoiceRecord> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: InvoiceRecord }>(`/invoices/${id}/cancel`, { reason });
      return res.data.data;
    }
    if (!reason.trim()) throw new ApiError('Cancellation reason is required', 422);
    const db = getMockDb();
    const inv = db.invoices.find((i) => i.id === id);
    if (!inv) throw new ApiError('Invoice not found', 404);
    if (inv.documentStatus === 'CANCELLED') throw new ApiError('Invoice is already cancelled', 409);

    const now = new Date().toISOString();
    inv.documentStatus = 'CANCELLED';
    inv.cancelReason = reason;
    inv.updatedAt = now;
    inv.activities.push({
      id: `act-${Date.now()}`,
      action: 'INVOICE_CANCELLED',
      actorName: actor.name,
      timestamp: now,
      details: `Cancelled: ${reason}`,
    });
    appendMockAudit(db, actor, 'INVOICE_CANCELLED', 'INVOICE', inv.id, `Cancelled ${inv.invoiceNumber || inv.id}: ${reason}`);
    saveMockDb(db);
    return inv;
  },

  async bulkDeleteDrafts(
    ids: string[],
    actor: UserProfile
  ): Promise<{
    deletedIds: string[];
    deletedCount: number;
    skipped: Array<{ id: string; invoiceNumber: string | null; documentStatus: string; reason: string }>;
  }> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{
        data: {
          deletedIds: string[];
          deletedCount: number;
          skipped: Array<{ id: string; invoiceNumber: string | null; documentStatus: string; reason: string }>;
        };
      }>('/invoices/bulk-delete', { ids });
      return res.data.data;
    }

    if (!actor.permissions.includes('invoices:delete_draft')) {
      throw new ApiError('Missing required permission: invoices:delete_draft', 403, 'FORBIDDEN');
    }
    const db = getMockDb();
    const canReadAll = actor.permissions.includes('invoices:read_all');
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    const deletedIds: string[] = [];
    const skipped: Array<{ id: string; invoiceNumber: string | null; documentStatus: string; reason: string }> = [];

    for (const id of uniqueIds) {
      const inv = db.invoices.find((i) => i.id === id);
      if (!inv) {
        skipped.push({ id, invoiceNumber: null, documentStatus: 'UNKNOWN', reason: 'Invoice not found' });
        continue;
      }
      if (!canReadAll && inv.createdById !== actor.id) {
        skipped.push({ id, invoiceNumber: inv.invoiceNumber, documentStatus: inv.documentStatus, reason: 'Forbidden' });
        continue;
      }
      if (inv.documentStatus !== 'DRAFT' || inv.invoiceNumber) {
        skipped.push({
          id,
          invoiceNumber: inv.invoiceNumber,
          documentStatus: inv.documentStatus,
          reason: 'Only draft invoices can be permanently deleted; issued invoices require Void / Cancel',
        });
        continue;
      }
      if (db.payments.some((p) => p.invoiceId === id)) {
        skipped.push({
          id,
          invoiceNumber: inv.invoiceNumber,
          documentStatus: inv.documentStatus,
          reason: 'Draft has linked payment records',
        });
        continue;
      }
      deletedIds.push(id);
    }

    if (deletedIds.length === 0) {
      throw new ApiError(skipped[0]?.reason || 'No eligible draft invoices to delete', 409, 'NO_ELIGIBLE_DRAFTS');
    }

    const delSet = new Set(deletedIds);
    db.invoices = db.invoices.filter((i) => !delSet.has(i.id));
    appendMockAudit(
      db,
      actor,
      deletedIds.length === 1 ? 'DRAFT_INVOICE_DELETED' : 'BULK_DRAFT_INVOICES_DELETED',
      'INVOICE',
      deletedIds[0],
      `Permanently deleted ${deletedIds.length} draft invoice(s)`
    );
    saveMockDb(db);
    return { deletedIds, deletedCount: deletedIds.length, skipped };
  },

  async bulkCancelInvoices(
    ids: string[],
    reason: string,
    actor: UserProfile
  ): Promise<{
    cancelledIds: string[];
    cancelledCount: number;
    skipped: Array<{ id: string; invoiceNumber: string | null; documentStatus: string; reason: string }>;
  }> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{
        data: {
          cancelledIds: string[];
          cancelledCount: number;
          skipped: Array<{ id: string; invoiceNumber: string | null; documentStatus: string; reason: string }>;
        };
      }>('/invoices/bulk-cancel', { ids, reason });
      return res.data.data;
    }

    if (!actor.permissions.includes('invoices:cancel')) {
      throw new ApiError('Missing required permission: invoices:cancel', 403, 'FORBIDDEN');
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      throw new ApiError('Void / cancellation reason must be at least 3 characters', 422);
    }

    const db = getMockDb();
    const canReadAll = actor.permissions.includes('invoices:read_all');
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    const cancelledIds: string[] = [];
    const skipped: Array<{ id: string; invoiceNumber: string | null; documentStatus: string; reason: string }> = [];
    const now = new Date().toISOString();

    for (const id of uniqueIds) {
      const inv = db.invoices.find((i) => i.id === id);
      if (!inv) {
        skipped.push({ id, invoiceNumber: null, documentStatus: 'UNKNOWN', reason: 'Invoice not found' });
        continue;
      }
      if (!canReadAll && inv.createdById !== actor.id) {
        skipped.push({ id, invoiceNumber: inv.invoiceNumber, documentStatus: inv.documentStatus, reason: 'Forbidden' });
        continue;
      }
      if (inv.documentStatus === 'DRAFT' || inv.documentStatus === 'CANCELLED') {
        skipped.push({
          id,
          invoiceNumber: inv.invoiceNumber,
          documentStatus: inv.documentStatus,
          reason: inv.documentStatus === 'DRAFT' ? 'Draft invoices must be deleted instead of voided' : 'Already cancelled',
        });
        continue;
      }
      inv.documentStatus = 'CANCELLED';
      inv.cancelReason = cleanReason;
      inv.updatedAt = now;
      inv.activities.push({
        id: `act-${Date.now()}`,
        action: 'INVOICE_CANCELLED',
        actorName: actor.name,
        timestamp: now,
        details: `Voided / cancelled: ${cleanReason}`,
      });
      cancelledIds.push(id);
    }

    if (cancelledIds.length === 0) {
      throw new ApiError(skipped[0]?.reason || 'No eligible issued invoices to void', 409);
    }

    appendMockAudit(db, actor, 'INVOICE_CANCELLED', 'INVOICE', cancelledIds[0], `Voided ${cancelledIds.length} invoice(s): ${cleanReason}`);
    saveMockDb(db);
    return { cancelledIds, cancelledCount: cancelledIds.length, skipped };
  },

  async duplicateInvoice(id: string, actor: UserProfile): Promise<InvoiceRecord> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: InvoiceRecord }>(`/invoices/${id}/duplicate`);
      return res.data.data;
    }
    const db = getMockDb();
    const src = db.invoices.find((i) => i.id === id);
    if (!src) throw new ApiError('Invoice not found', 404);
    const now = new Date().toISOString();
    const copy: InvoiceRecord = {
      ...JSON.parse(JSON.stringify(src)),
      id: `inv-${Date.now()}`,
      invoiceNumber: null,
      documentStatus: 'DRAFT',
      paymentStatus: 'UNPAID',
      paidAmount: 0,
      outstandingAmount: Number(src.breakdown.grandTotal),
      createdById: actor.id,
      createdByName: actor.name,
      invoiceDate: now.slice(0, 10),
      finalizedAt: undefined,
      issuedAt: undefined,
      cancelReason: undefined,
      createdAt: now,
      updatedAt: now,
      activities: [
        { id: `act-${Date.now()}`, action: 'INVOICE_DUPLICATED', actorName: actor.name, timestamp: now, details: `Duplicated from ${src.invoiceNumber || src.id}` },
      ],
    };
    db.invoices.unshift(copy);
    saveMockDb(db);
    return copy;
  },

  async listNotes(): Promise<CreditDebitNote[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: CreditDebitNote[] }>('/invoices/credit-debit-notes');
      return res.data.data;
    }
    return getMockDb().notes;
  },

  async getPdfDownloadPath(invoiceId: string): Promise<string | null> {
    if (env.useMockApi) return null;
    const res = await httpClient.get<{ data: { fileId: string; downloadPath: string } }>(
      `/invoices/${invoiceId}/pdf`
    );
    return res.data.data.downloadPath;
  },

  async shareInvoiceEmail(invoiceId: string, email: string, message?: string): Promise<{ messageId: string }> {
    if (env.useMockApi) {
      throw new ApiError('Email delivery requires backend SMTP/Mailpit connection (VITE_USE_MOCK_API=false)', 503, 'MOCK_MODE');
    }
    const res = await httpClient.post<{ data: { messageId: string } }>(`/invoices/${invoiceId}/share`, {
      email,
      message,
    });
    return res.data.data;
  },

  async calculateRemote(
    templateId: string,
    payload: {
      placeOfSupplyCode: string;
      taxType?: TransactionTaxType;
      targetInclusiveGrandTotal?: number | null;
      currencyCode: string;
      isReverseCharge: boolean;
      invoiceDiscountType: DiscountType;
      invoiceDiscountValue: number;
      additionalCharges: number;
      items: LineItemInput[];
    }
  ): Promise<{ items: InvoiceRecord['items']; breakdown: InvoiceRecord['breakdown'] } | null> {
    if (env.useMockApi) return null;
    const res = await httpClient.post<{
      data: { items: InvoiceRecord['items']; breakdown: InvoiceRecord['breakdown'] };
    }>(`/templates/${templateId}/calculate`, payload);
    return res.data.data;
  },

  async uploadPrivateFile(
    file: File,
    entityType: string,
    fileKind: string
  ): Promise<{ id: string; originalName: string; downloadPath: string }> {
    if (env.useMockApi) {
      return { id: `mock-file-${Date.now()}`, originalName: file.name, downloadPath: '' };
    }
    const formData = new FormData();
    formData.append('file', file);
    formData.append('entityType', entityType);
    formData.append('fileKind', fileKind);
    const res = await httpClient.post<{
      data: { id: string; originalName: string; downloadPath: string };
    }>('/files/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async createNote(
    input: {
      noteType: 'CREDIT_NOTE' | 'DEBIT_NOTE';
      originalInvoiceId: string;
      reason: string;
      subtotalAmount: number;
      taxRate: number;
    },
    actor: UserProfile
  ): Promise<CreditDebitNote> {
    if (!env.useMockApi) {
      const endpoint = input.noteType === 'CREDIT_NOTE' ? 'credit-notes' : 'debit-notes';
      const res = await httpClient.post<{ data: CreditDebitNote }>(`/invoices/${input.originalInvoiceId}/${endpoint}`, input);
      return res.data.data;
    }
    const db = getMockDb();
    const inv = db.invoices.find((i) => i.id === input.originalInvoiceId);
    if (!inv || inv.documentStatus !== 'ISSUED') {
      throw new ApiError('Credit/Debit notes can only reference issued invoices', 422);
    }
    const taxAmount = Math.round(input.subtotalAmount * (input.taxRate / 100) * 100) / 100;
    const totalAmount = Math.round((input.subtotalAmount + taxAmount) * 100) / 100;
    const prefix = input.noteType === 'CREDIT_NOTE' ? 'CN' : 'DN';
    const created: CreditDebitNote = {
      id: `note-${Date.now()}`,
      noteNumber: `${prefix}/2026-27/${String(db.notes.length + 1).padStart(4, '0')}`,
      noteType: input.noteType,
      originalInvoiceId: inv.id,
      originalInvoiceNumber: inv.invoiceNumber || inv.id,
      customerName: inv.customerName,
      noteDate: new Date().toISOString().slice(0, 10),
      reason: input.reason,
      subtotalAmount: input.subtotalAmount,
      taxAmount,
      totalAmount,
      status: 'ISSUED',
      createdByName: actor.name,
    };
    db.notes.unshift(created);
    appendMockAudit(db, actor, `${input.noteType}_ISSUED`, 'NOTE', created.id, `Issued ${created.noteNumber} against ${created.originalInvoiceNumber}`);
    saveMockDb(db);
    return created;
  },
};
