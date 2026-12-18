import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requireAuth, requirePermission, type AuthedRequest } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { auditService } from '../audit/audit.service.js';
import { fileService } from '../files/file.service.js';
import { emailService } from '../notifications/email.service.js';
import { pdfService } from '../pdf/pdf.service.js';
import { invoiceService } from './invoice.service.js';

export const invoiceRouter = Router();

const customCustomerSchema = z.object({
  name: z.string().min(1, 'Customer name is required').max(150),
  billingAddress: z.string().max(500).optional(),
  mobileNumber: z.string().max(30).optional(),
  email: z.string().email('Invalid custom customer email').optional().or(z.literal('')),
  gstin: z.string().max(20).optional(),
  stateCode: z.string().max(4).optional(),
  stateName: z.string().max(80).optional(),
  pinCode: z.string().max(12).optional(),
});

const saveInvoiceSchema = z
  .object({
    id: z.string().uuid().optional(),
    templateId: z.string().uuid(),
    customerId: z.string().uuid().optional().nullable(),
    customCustomer: customCustomerSchema.optional().nullable(),
    saveAsCustomer: z.boolean().optional(),
    invoiceDate: z.string().min(8),
    dueDate: z.string().optional(),
    placeOfSupplyCode: z.string().optional(),
    taxType: z
      .enum([
        'AUTO',
        'INTRA_STATE_CGST_SGST',
        'INTRA_STATE_CGST_UTGST',
        'INTER_STATE_IGST',
        'IGST_SEZ_EXPORT',
        'EXEMPT_OR_ZERO',
      ])
      .optional(),
    targetInclusiveGrandTotal: z.number().nonnegative().optional().nullable(),
    isReverseCharge: z.boolean().optional(),
    currencyCode: z.string().length(3).optional(),
    exchangeRate: z.number().positive().optional(),
    invoiceDiscountType: z.enum(['NONE', 'FIXED', 'PERCENT']).optional(),
    invoiceDiscountValue: z.number().min(0).optional(),
    additionalCharges: z.number().min(0).optional(),
    dynamicFieldValues: z.record(z.unknown()).optional(),
    items: z.array(z.any()).min(1),
    notes: z.string().optional(),
    termsAndConditions: z.string().optional(),
  })
  .refine((data) => Boolean(data.customerId || data.customCustomer?.name?.trim()), {
    message: 'Either an existing customerId or customCustomer.name is required',
    path: ['customerId'],
  });

const cancelSchema = z.object({ reason: z.string().min(3, 'Cancellation reason is required') });

const noteSchema = z.object({
  reason: z.string().min(3),
  subtotalAmount: z.number().positive(),
  taxRate: z.number().min(0).max(100),
});

invoiceRouter.get(
  '/',
  requireAuth,
  requireAnyPermission(['invoices:read_all', 'invoices:read_own']),
  async (req: AuthedRequest, res, next) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const offset = req.query.offset ? Number(req.query.offset) : undefined;
      const data = await invoiceService.list(req.user!, {
        status: req.query.status as string | undefined,
        paymentStatus: req.query.paymentStatus as string | undefined,
        customerId: req.query.customerId as string | undefined,
        search: req.query.search as string | undefined,
        limit: Number.isFinite(limit) ? limit : undefined,
        offset: Number.isFinite(offset) ? offset : undefined,
      });
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.get(
  '/credit-debit-notes',
  requireAuth,
  requirePermission('notes:read'),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.listCreditDebitNotes();
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.post(
  '/',
  requireAuth,
  requirePermission('invoices:write_draft'),
  validateBody(saveInvoiceSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.saveDraft(req.body, req.user!);
      res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.get(
  '/:id',
  requireAuth,
  requireAnyPermission(['invoices:read_all', 'invoices:read_own']),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.getById(String(req.params.id), req.user!);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.put(
  '/:id',
  requireAuth,
  requirePermission('invoices:write_draft'),
  validateBody(saveInvoiceSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.saveDraft({ ...req.body, id: String(req.params.id) }, req.user!);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

const finalizeSchema = z
  .object({
    customInvoiceCode: z.string().max(20).optional(),
    idempotencyKey: z.string().min(8).max(120).optional(),
    initialPayment: z
      .object({
        paymentStatus: z.enum(['UNPAID', 'PAID', 'PARTIALLY_PAID']),
        amount: z.number().nonnegative(),
        paymentMethod: z.string().min(1).max(30),
        transactionReference: z.string().max(120).optional(),
        paymentDate: z.string().optional(),
      })
      .optional(),
  })
  .optional();

const saveAndFinalizeSchema = z
  .object({
    id: z.string().uuid().optional(),
    templateId: z.string().uuid(),
    customerId: z.string().uuid().optional().nullable(),
    customCustomer: customCustomerSchema.optional().nullable(),
    saveAsCustomer: z.boolean().optional(),
    invoiceDate: z.string().min(8),
    dueDate: z.string().optional(),
    placeOfSupplyCode: z.string().optional(),
    taxType: z
      .enum([
        'AUTO',
        'INTRA_STATE_CGST_SGST',
        'INTRA_STATE_CGST_UTGST',
        'INTER_STATE_IGST',
        'IGST_SEZ_EXPORT',
        'EXEMPT_OR_ZERO',
      ])
      .optional(),
    targetInclusiveGrandTotal: z.number().nonnegative().optional().nullable(),
    isReverseCharge: z.boolean().optional(),
    currencyCode: z.string().length(3).optional(),
    exchangeRate: z.number().positive().optional(),
    invoiceDiscountType: z.enum(['NONE', 'FIXED', 'PERCENT']).optional(),
    invoiceDiscountValue: z.number().min(0).optional(),
    additionalCharges: z.number().min(0).optional(),
    dynamicFieldValues: z.record(z.unknown()).optional(),
    items: z.array(z.any()).min(1),
    notes: z.string().optional(),
    termsAndConditions: z.string().optional(),
    customInvoiceCode: z.string().max(20).optional(),
    idempotencyKey: z.string().min(8).max(120).optional(),
    initialPayment: z
      .object({
        paymentStatus: z.enum(['UNPAID', 'PAID', 'PARTIALLY_PAID']),
        amount: z.number().nonnegative(),
        paymentMethod: z.string().min(1).max(30),
        transactionReference: z.string().max(120).optional(),
        paymentDate: z.string().optional(),
      })
      .optional(),
  })
  .refine((data) => Boolean(data.customerId || data.customCustomer?.name?.trim()), {
    message: 'Either an existing customerId or customCustomer.name is required',
    path: ['customerId'],
  });

invoiceRouter.post(
  '/save-and-finalize',
  requireAuth,
  requirePermission('invoices:write_draft'),
  requirePermission('invoices:finalize'),
  validateBody(saveAndFinalizeSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const headerKey = typeof req.headers['x-idempotency-key'] === 'string' ? req.headers['x-idempotency-key'] : undefined;
      const data = await invoiceService.saveAndFinalize(
        {
          ...req.body,
          idempotencyKey: req.body?.idempotencyKey || headerKey,
        },
        req.user!
      );
      res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

const bulkIdsSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'Select at least one invoice').max(100, 'Maximum 100 invoices per bulk operation'),
});

const bulkCancelSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'Select at least one invoice').max(100, 'Maximum 100 invoices per bulk operation'),
  reason: z.string().trim().min(3, 'Void / cancellation reason must be at least 3 characters'),
});

invoiceRouter.post(
  '/bulk-delete',
  requireAuth,
  requirePermission('invoices:delete_draft'),
  validateBody(bulkIdsSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.bulkDeleteDrafts(req.body.ids, req.user!);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.post(
  '/bulk-cancel',
  requireAuth,
  requirePermission('invoices:cancel'),
  validateBody(bulkCancelSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.bulkCancel(req.body.ids, req.body.reason, req.user!);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('invoices:delete_draft'),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.bulkDeleteDrafts([String(req.params.id)], req.user!);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.post(
  '/:id/finalize',
  requireAuth,
  requirePermission('invoices:finalize'),
  validateBody(finalizeSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const headerKey = typeof req.headers['x-idempotency-key'] === 'string' ? req.headers['x-idempotency-key'] : undefined;
      const data = await invoiceService.finalize(
        String(req.params.id),
        req.user!,
        req.body?.initialPayment,
        req.body?.customInvoiceCode,
        req.body?.idempotencyKey || headerKey
      );
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.post(
  '/:id/cancel',
  requireAuth,
  requirePermission('invoices:cancel'),
  validateBody(cancelSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.cancel(String(req.params.id), req.body.reason, req.user!);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.post(
  '/:id/duplicate',
  requireAuth,
  requirePermission('invoices:write_draft'),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.duplicate(String(req.params.id), req.user!);
      res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.get(
  '/:id/pdf',
  requireAuth,
  requirePermission('invoices:pdf'),
  async (req: AuthedRequest, res, next) => {
    try {
      // Enforce read scope before generating/returning signed download path
      await invoiceService.getById(String(req.params.id), req.user!);
      const data = await pdfService.generateAndStoreInvoicePdf(String(req.params.id), req.user!.id);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.post(
  '/:id/share',
  requireAuth,
  requirePermission('invoices:pdf'),
  validateBody(z.object({ email: z.string().email(), message: z.string().max(1000).optional() })),
  async (req: AuthedRequest, res, next) => {
    try {
      const inv = await invoiceService.getById(String(req.params.id), req.user!);
      const { fileId } = await pdfService.generateAndStoreInvoicePdf(inv.id, req.user!.id);
      const { record, buffer } = await fileService.readPrivateFile(fileId);
      const sent = await emailService.sendInvoiceEmail({
        to: req.body.email,
        subject: `Invoice ${inv.invoiceNumber || 'Draft'} (${inv.currencyCode} ${inv.breakdown.grandTotal})`,
        htmlBody: `<p>${req.body.message || `Please find attached invoice ${inv.invoiceNumber || inv.id}.`}</p>`,
        pdfBuffer: buffer,
        pdfFilename: record.originalName,
      });
      await auditService.record({
        actorUserId: req.user!.id,
        action: 'INVOICE_EMAILED',
        entityType: 'INVOICE',
        entityId: inv.id,
        summary: `Emailed invoice ${inv.invoiceNumber || inv.id} to ${req.body.email}`,
      });
      res.json({ success: true, data: sent, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.post(
  '/:id/credit-notes',
  requireAuth,
  requirePermission('notes:write'),
  validateBody(noteSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.createCreditDebitNote(
        { noteType: 'CREDIT_NOTE', originalInvoiceId: String(req.params.id), ...req.body },
        req.user!
      );
      res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

invoiceRouter.post(
  '/:id/debit-notes',
  requireAuth,
  requirePermission('notes:write'),
  validateBody(noteSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await invoiceService.createCreditDebitNote(
        { noteType: 'DEBIT_NOTE', originalInvoiceId: String(req.params.id), ...req.body },
        req.user!
      );
      res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
