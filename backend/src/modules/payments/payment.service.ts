import type { Prisma } from '@prisma/client';
import { getPrisma } from '../../db/prisma.js';
import type { AuthUserContext } from '../../middleware/auth.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';
import { notificationService } from '../notifications/notification.service.js';

export async function generateUniquePaymentNumber(tx: Prisma.TransactionClient): Promise<string> {
  const count = await tx.payment.count();
  let seq = count + 1;
  let candidate = `PAY/2026-27/${String(seq).padStart(4, '0')}`;
  while (await tx.payment.findUnique({ where: { paymentNumber: candidate }, select: { id: true } })) {
    seq += 1;
    candidate = `PAY/2026-27/${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

function resolvePaymentCustomerName(invoice: {
  customer: { name: string } | null;
  customCustomer: unknown;
}): string {
  const custom = (invoice.customCustomer as Record<string, unknown> | null) || null;
  return invoice.customer?.name || String(custom?.name || 'Walk-in Customer');
}

export const paymentService = {
  async listAll(user?: AuthUserContext) {
    const prisma = await getPrisma();
    const canReadAll = !user || user.permissions.includes('invoices:read_all');
    const rows = await prisma.payment.findMany({
      where: canReadAll ? undefined : { invoice: { createdById: user.id } },
      include: { invoice: { include: { customer: true } }, recordedBy: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((p) => ({
      id: p.id,
      paymentNumber: p.paymentNumber,
      invoiceId: p.invoiceId,
      invoiceNumber: p.invoice.invoiceNumber || p.invoiceId,
      customerName: resolvePaymentCustomerName(p.invoice),
      paymentDate: p.paymentDate.toISOString().slice(0, 10),
      amount: Number(p.amount),
      paymentMethod: p.paymentMethod,
      transactionReference: p.transactionReference || '',
      notes: p.notes ?? undefined,
      status: p.status,
      recordedByName: p.recordedBy.name,
      createdAt: p.createdAt.toISOString(),
    }));
  },

  async listByInvoice(invoiceId: string, user?: AuthUserContext) {
    const prisma = await getPrisma();
    if (user && !user.permissions.includes('invoices:read_all')) {
      const inv = await prisma.invoice.findUnique({ where: { id: invoiceId }, select: { createdById: true } });
      if (!inv) throw new NotFoundError('Invoice not found');
      if (inv.createdById !== user.id) {
        throw new ForbiddenError('Cannot view payments for another employee invoice');
      }
    }
    const rows = await prisma.payment.findMany({
      where: { invoiceId },
      include: { invoice: { include: { customer: true } }, recordedBy: true },
      orderBy: { paymentDate: 'desc' },
    });
    return rows.map((p) => ({
      id: p.id,
      paymentNumber: p.paymentNumber,
      invoiceId: p.invoiceId,
      invoiceNumber: p.invoice.invoiceNumber || p.invoiceId,
      customerName: resolvePaymentCustomerName(p.invoice),
      paymentDate: p.paymentDate.toISOString().slice(0, 10),
      amount: Number(p.amount),
      paymentMethod: p.paymentMethod,
      transactionReference: p.transactionReference || '',
      notes: p.notes ?? undefined,
      status: p.status,
      recordedByName: p.recordedBy.name,
      createdAt: p.createdAt.toISOString(),
    }));
  },

  async recordPayment(
    invoiceId: string,
    input: {
      paymentDate: string;
      amount: number;
      paymentMethod: string;
      transactionReference?: string;
      notes?: string;
      allowOverpayment?: boolean;
    },
    user: AuthUserContext
  ) {
    if (input.amount <= 0) throw new ValidationError('Payment amount must be greater than zero');
    const prisma = await getPrisma();

    const created = await prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          invoice_number: string | null;
          document_status: string;
          created_by: string;
          grand_total: string;
          paid_amount: string;
          outstanding_amount: string;
        }>
      >`SELECT id, invoice_number, document_status, created_by::text, grand_total::text, paid_amount::text, outstanding_amount::text FROM invoices WHERE id = ${invoiceId}::uuid FOR UPDATE`;

      const inv = lockedRows[0];
      if (!inv) throw new NotFoundError('Invoice not found');
      if (!user.permissions.includes('invoices:read_all') && inv.created_by !== user.id) {
        throw new ForbiddenError('Cannot record payment for another employee invoice');
      }
      if (inv.document_status !== 'ISSUED' && inv.document_status !== 'FINALIZED') {
        throw new ConflictError('Payments can only be recorded against issued invoices');
      }

      const outstanding = Number(inv.outstanding_amount);
      if (!input.allowOverpayment && input.amount > outstanding + 0.001) {
        throw new ValidationError(
          `Payment amount (${input.amount}) exceeds outstanding balance (${outstanding.toFixed(2)})`
        );
      }

      const grand = Number(inv.grand_total);
      const newPaid = Math.round((Number(inv.paid_amount) + input.amount) * 100) / 100;
      const newOutstanding = Math.max(0, Math.round((grand - newPaid) * 100) / 100);
      const newPaymentStatus =
        newPaid > grand ? 'OVERPAID' : newPaid >= grand ? 'PAID' : 'PARTIALLY_PAID';

      const isAdmin = user.roleCode === 'COMPANY_ADMIN';
      if (!isAdmin) {
        if (newPaymentStatus === 'PARTIALLY_PAID' && !user.permissions.includes('payments:partial')) {
          throw new ForbiddenError('Missing required permission: payments:partial');
        }
        if (
          (newPaymentStatus === 'PAID' || newPaymentStatus === 'OVERPAID') &&
          !user.permissions.includes('payments:mark_paid')
        ) {
          throw new ForbiddenError('Missing required permission: payments:mark_paid');
        }
      }

      const paymentNumber = await generateUniquePaymentNumber(tx);

      const rec = await tx.payment.create({
        data: {
          invoiceId,
          paymentNumber,
          paymentDate: new Date(input.paymentDate),
          amount: input.amount,
          paymentMethod: input.paymentMethod,
          transactionReference: input.transactionReference ?? null,
          notes: input.notes ?? null,
          status: 'COMPLETED',
          recordedById: user.id,
        },
        include: { invoice: { include: { customer: true } }, recordedBy: true },
      });

      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          paidAmount: newPaid,
          outstandingAmount: newOutstanding,
          paymentStatus: newPaymentStatus,
        },
      });

      await auditService.record(
        {
          actorUserId: user.id,
          action: 'PAYMENT_RECORDED',
          entityType: 'PAYMENT',
          entityId: rec.id,
          summary: `Recorded ${paymentNumber} (₹${input.amount.toFixed(2)}) against ${inv.invoice_number}`,
          beforeState: { paidAmount: Number(inv.paid_amount), outstandingAmount: outstanding },
          afterState: { paidAmount: newPaid, outstandingAmount: newOutstanding, paymentStatus: newPaymentStatus },
        },
        tx
      );

      return rec;
    });

    await notificationService.emitToRoleCodes(['COMPANY_ADMIN', 'ACCOUNTS_MANAGER'], {
      eventType: 'PAYMENT_RECEIVED',
      title: 'Payment Recorded',
      message: `${created.paymentNumber} (₹${input.amount.toFixed(2)}) recorded for ${created.invoice.invoiceNumber}.`,
      linkTo: '/payments',
    });

    return {
      id: created.id,
      paymentNumber: created.paymentNumber,
      invoiceId: created.invoiceId,
      invoiceNumber: created.invoice.invoiceNumber || created.invoiceId,
      customerName: resolvePaymentCustomerName(created.invoice),
      paymentDate: created.paymentDate.toISOString().slice(0, 10),
      amount: Number(created.amount),
      paymentMethod: created.paymentMethod,
      transactionReference: created.transactionReference || '',
      notes: created.notes ?? undefined,
      status: created.status,
      recordedByName: created.recordedBy.name,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async reversePayment(paymentId: string, reason: string, user: AuthUserContext) {
    const prisma = await getPrisma();
    return prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new NotFoundError('Payment not found');
      if (payment.status === 'REVERSED') throw new ConflictError('Payment is already reversed');

      const inv = await tx.invoice.findUniqueOrThrow({ where: { id: payment.invoiceId } });
      const newPaid = Math.max(0, Math.round((Number(inv.paidAmount) - Number(payment.amount)) * 100) / 100);
      const newOutstanding = Math.max(0, Math.round((Number(inv.grandTotal) - newPaid) * 100) / 100);
      const newStatus = newPaid === 0 ? 'UNPAID' : newPaid < Number(inv.grandTotal) ? 'PARTIALLY_PAID' : 'PAID';

      await tx.payment.update({
        where: { id: paymentId },
        data: { status: 'REVERSED', reversalReason: reason },
      });
      await tx.invoice.update({
        where: { id: inv.id },
        data: { paidAmount: newPaid, outstandingAmount: newOutstanding, paymentStatus: newStatus },
      });
      await auditService.record(
        {
          actorUserId: user.id,
          action: 'PAYMENT_REVERSED',
          entityType: 'PAYMENT',
          entityId: paymentId,
          summary: `Reversed ${payment.paymentNumber}: ${reason}`,
        },
        tx
      );
      return { reversed: true, paymentId };
    });
  },
};
