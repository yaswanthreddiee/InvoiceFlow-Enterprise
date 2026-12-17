import { env } from '@/config/env';
import type { PaymentMethod, PaymentRecord, UserProfile } from '@/types';
import { ApiError, httpClient } from './apiClient';
import { appendMockAudit, getMockDb, saveMockDb } from './mockDb';

export interface RecordPaymentInput {
  invoiceId: string;
  paymentDate: string;
  amount: number;
  paymentMethod: PaymentMethod;
  transactionReference: string;
  notes?: string;
}

export const paymentService = {
  async listPayments(): Promise<PaymentRecord[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: PaymentRecord[] }>('/payments');
      return res.data.data;
    }
    return getMockDb().payments;
  },

  async listByInvoice(invoiceId: string): Promise<PaymentRecord[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: PaymentRecord[] }>(`/invoices/${invoiceId}/payments`);
      return res.data.data;
    }
    return getMockDb().payments.filter((p) => p.invoiceId === invoiceId);
  },

  async recordPayment(input: RecordPaymentInput, actor: UserProfile): Promise<PaymentRecord> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: PaymentRecord }>(`/invoices/${input.invoiceId}/payments`, input);
      return res.data.data;
    }

    if (input.amount <= 0) throw new ApiError('Payment amount must be greater than zero', 422);
    if (!actor.permissions.includes('payments:write') && actor.roleCode !== 'COMPANY_ADMIN') {
      throw new ApiError('Missing required permission: payments:write', 403, 'FORBIDDEN');
    }
    const db = getMockDb();
    const inv = db.invoices.find((i) => i.id === input.invoiceId);
    if (!inv) throw new ApiError('Invoice not found', 404);
    if (inv.documentStatus !== 'ISSUED') {
      throw new ApiError('Payments can only be recorded against issued invoices', 409);
    }

    const grand = Number(inv.breakdown.grandTotal);
    const newPaid = Math.round((inv.paidAmount + input.amount) * 100) / 100;
    const newStatus = newPaid > grand ? 'OVERPAID' : newPaid >= grand ? 'PAID' : 'PARTIALLY_PAID';
    if (actor.roleCode !== 'COMPANY_ADMIN') {
      if (newStatus === 'PARTIALLY_PAID' && !actor.permissions.includes('payments:partial')) {
        throw new ApiError('Missing required permission: payments:partial', 403, 'FORBIDDEN');
      }
      if ((newStatus === 'PAID' || newStatus === 'OVERPAID') && !actor.permissions.includes('payments:mark_paid')) {
        throw new ApiError('Missing required permission: payments:mark_paid', 403, 'FORBIDDEN');
      }
    }

    const payment: PaymentRecord = {
      id: `pay-${Date.now()}`,
      paymentNumber: `PAY/2026-27/${String(db.payments.length + 1).padStart(4, '0')}`,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber || inv.id,
      customerName: inv.customerName,
      paymentDate: input.paymentDate,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      transactionReference: input.transactionReference,
      notes: input.notes,
      recordedByName: actor.name,
      createdAt: new Date().toISOString(),
    };

    inv.paidAmount = newPaid;
    inv.outstandingAmount = Math.max(0, Math.round((grand - newPaid) * 100) / 100);
    inv.paymentStatus =
      newPaid > grand ? 'OVERPAID' : newPaid === grand ? 'PAID' : 'PARTIALLY_PAID';
    inv.updatedAt = new Date().toISOString();
    inv.activities.push({
      id: `act-${Date.now()}`,
      action: 'PAYMENT_RECORDED',
      actorName: actor.name,
      timestamp: inv.updatedAt,
      details: `Recorded ${payment.paymentNumber} for ₹${input.amount.toFixed(2)} via ${input.paymentMethod}`,
    });

    const cust = db.customers.find((c) => c.id === inv.customerId);
    if (cust) {
      cust.outstandingBalance = Math.max(0, Math.round((cust.outstandingBalance - input.amount) * 100) / 100);
    }

    db.payments.unshift(payment);
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      eventType: 'PAYMENT_RECEIVED',
      title: 'Payment Recorded',
      message: `${payment.paymentNumber} (₹${input.amount.toFixed(2)}) recorded for ${payment.invoiceNumber}.`,
      channel: 'IN_APP',
      isRead: false,
      createdAt: new Date().toISOString(),
      linkTo: '/payments',
    });
    appendMockAudit(db, actor, 'PAYMENT_RECORDED', 'PAYMENT', payment.id, `Recorded ${payment.paymentNumber} against ${payment.invoiceNumber}`);
    saveMockDb(db);
    return payment;
  },

  async getReceiptDownloadPath(paymentId: string): Promise<string | null> {
    if (env.useMockApi) return null;
    const res = await httpClient.get<{ data: { fileId: string; downloadPath: string } }>(
      `/payments/${paymentId}/receipt`
    );
    return res.data.data.downloadPath;
  },
};
