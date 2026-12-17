import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requireAuth, requirePermission, type AuthedRequest } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { pdfService } from '../pdf/pdf.service.js';
import { paymentService } from './payment.service.js';

export const paymentRouter = Router();

const recordPaymentSchema = z.object({
  paymentDate: z.string().min(8),
  amount: z.number().positive('Payment amount must be greater than 0'),
  paymentMethod: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER']),
  transactionReference: z.string().max(120).optional(),
  notes: z.string().optional(),
  allowOverpayment: z.boolean().optional(),
});

const reverseSchema = z.object({
  reason: z.string().min(3, 'Reversal reason is required'),
});

paymentRouter.get(
  '/payments',
  requireAuth,
  requireAnyPermission(['payments:read', 'payments:history']),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await paymentService.listAll(req.user!);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

paymentRouter.get(
  '/invoices/:id/payments',
  requireAuth,
  requireAnyPermission(['payments:read', 'payments:history']),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await paymentService.listByInvoice(String(req.params.id), req.user!);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

paymentRouter.post(
  '/invoices/:id/payments',
  requireAuth,
  requirePermission('payments:write'),
  validateBody(recordPaymentSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await paymentService.recordPayment(String(req.params.id), req.body, req.user!);
      res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

paymentRouter.post(
  '/payments/:id/reverse',
  requireAuth,
  requirePermission('payments:write'),
  validateBody(reverseSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await paymentService.reversePayment(String(req.params.id), req.body.reason, req.user!);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

paymentRouter.get(
  '/payments/:id/receipt',
  requireAuth,
  requireAnyPermission(['payments:read', 'payments:history']),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await pdfService.generateAndStoreReceiptPdf(String(req.params.id), req.user!.id);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
