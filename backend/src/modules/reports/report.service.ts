import { Decimal } from 'decimal.js';
import { getPrisma } from '../../db/prisma.js';
import type { AuthUserContext } from '../../middleware/auth.js';
import { auditService } from '../audit/audit.service.js';
import { amountToIndianWords } from '../calculations/calculation.service.js';

function resolvePresetDateRange(preset?: string, from?: string, to?: string): { gte?: Date; lte?: Date } | null {
  if (from || to) {
    return {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }
  if (!preset || preset === 'ALL') return null;

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const today = new Date(`${todayStr}T00:00:00Z`);

  switch (preset) {
    case 'TODAY':
      return { gte: today, lte: today };
    case 'LAST_7_DAYS': {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - 6);
      return { gte: d, lte: today };
    }
    case 'LAST_30_DAYS': {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - 29);
      return { gte: d, lte: today };
    }
    case 'THIS_MONTH': {
      const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      return { gte: start, lte: today };
    }
    case 'PREV_MONTH': {
      const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
      const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
      return { gte: start, lte: end };
    }
    case 'FINANCIAL_YEAR': {
      const yr = today.getUTCMonth() >= 3 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
      const start = new Date(Date.UTC(yr, 3, 1));
      return { gte: start, lte: today };
    }
    default:
      return null;
  }
}

export const reportService = {
  async getDashboardMetrics(user: AuthUserContext, filters?: { preset?: string; from?: string; to?: string }) {
    const prisma = await getPrisma();
    const canReadAll = user.permissions.includes('invoices:read_all');
    const dateRange = resolvePresetDateRange(filters?.preset, filters?.from, filters?.to);

    const invoiceWhere = {
      ...(canReadAll ? {} : { createdById: user.id }),
      ...(dateRange ? { invoiceDate: dateRange } : {}),
    };

    const [invoices, publishedTemplatesCount, totalEmployeesCount, recentAudits] = await Promise.all([
      prisma.invoice.findMany({
        where: invoiceWhere,
        select: {
          id: true,
          invoiceNumber: true,
          documentStatus: true,
          paymentStatus: true,
          invoiceDate: true,
          dueDate: true,
          currencyCode: true,
          taxableAmount: true,
          cgstAmount: true,
          sgstAmount: true,
          igstAmount: true,
          utgstAmount: true,
          grandTotal: true,
          paidAmount: true,
          outstandingAmount: true,
          customCustomer: true,
          customer: { select: { name: true } },
          createdBy: { select: { name: true } },
          template: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.template.count({ where: { status: 'PUBLISHED', deletedAt: null } }),
      prisma.user.count({ where: { status: 'ACTIVE', deletedAt: null } }),
      user.permissions.includes('audit:read')
        ? auditService.list({ page: 1, pageSize: 6 }).then((r) => r.items)
        : Promise.resolve([]),
    ]);

    const issued = invoices.filter((i) => i.documentStatus === 'ISSUED' || i.documentStatus === 'FINALIZED');

    const totalInvoiceValue = issued.reduce((s, i) => s.plus(Number(i.grandTotal)), new Decimal(0)).toNumber();
    const paidAmount = issued.reduce((s, i) => s.plus(Number(i.paidAmount)), new Decimal(0)).toNumber();
    const outstandingAmount = issued.reduce((s, i) => s.plus(Number(i.outstandingAmount)), new Decimal(0)).toNumber();
    const overdueList = issued.filter((i) => i.paymentStatus === 'OVERDUE');

    const statusBuckets = ['PAID', 'PARTIALLY_PAID', 'UNPAID', 'OVERDUE'].map((st) => {
      const matching = issued.filter((i) => i.paymentStatus === st);
      return {
        name: st.replace('_', ' '),
        value: matching.length,
        amount: matching.reduce((s, i) => s + Number(i.grandTotal), 0),
      };
    });

    const monthlyMap = new Map<string, { month: string; invoiced: number; collected: number; gst: number }>();
    for (const inv of issued) {
      const monthKey = inv.invoiceDate.toISOString().slice(0, 7);
      const cur = monthlyMap.get(monthKey) ?? { month: monthKey, invoiced: 0, collected: 0, gst: 0 };
      const totalTax =
        Number(inv.cgstAmount) + Number(inv.sgstAmount) + Number(inv.igstAmount) + Number(inv.utgstAmount);
      cur.invoiced += Number(inv.grandTotal);
      cur.collected += Number(inv.paidAmount);
      cur.gst += totalTax;
      monthlyMap.set(monthKey, cur);
    }

    const recentInvoices = invoices.slice(0, 5).map((inv) => {
      const custom = (inv.customCustomer as Record<string, unknown> | null) || null;
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerName: String(inv.customer?.name || custom?.name || 'Walk-in Customer'),
        templateName: inv.template.name,
        invoiceDate: inv.invoiceDate.toISOString().slice(0, 10),
        dueDate: inv.dueDate ? inv.dueDate.toISOString().slice(0, 10) : '',
        currencyCode: inv.currencyCode,
        createdByName: inv.createdBy.name,
        documentStatus: inv.documentStatus,
        paymentStatus: inv.paymentStatus,
        breakdown: { grandTotal: Number(inv.grandTotal).toFixed(2) },
      };
    });

    return {
      totalInvoices: invoices.length,
      totalInvoiceValue,
      paidAmount,
      outstandingAmount,
      overdueCount: overdueList.length,
      overdueAmount: overdueList.reduce((s, i) => s + Number(i.outstandingAmount), 0),
      draftCount: invoices.filter((i) => i.documentStatus === 'DRAFT').length,
      publishedTemplatesCount,
      totalEmployeesCount,
      monthlyTrends: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
      paymentStatusBreakdown: statusBuckets,
      recentInvoices,
      recentActivities: recentAudits,
    };
  },

  async getReportsBundle(user: AuthUserContext, filters: { from?: string; to?: string }) {
    const prisma = await getPrisma();
    const canReadAll = user.permissions.includes('invoices:read_all');

    const dateWhere =
      filters.from || filters.to
        ? {
            invoiceDate: {
              ...(filters.from ? { gte: new Date(filters.from) } : {}),
              ...(filters.to ? { lte: new Date(filters.to) } : {}),
            },
          }
        : {};

    const [rows, payments] = await Promise.all([
      prisma.invoice.findMany({
        where: {
          ...(canReadAll ? {} : { createdById: user.id }),
          documentStatus: { in: ['ISSUED', 'FINALIZED'] },
          ...dateWhere,
        },
        select: {
          id: true,
          invoiceNumber: true,
          customerId: true,
          customCustomer: true,
          documentStatus: true,
          paymentStatus: true,
          invoiceDate: true,
          dueDate: true,
          currencyCode: true,
          subtotalAmount: true,
          discountAmount: true,
          taxableAmount: true,
          cgstAmount: true,
          sgstAmount: true,
          igstAmount: true,
          utgstAmount: true,
          additionalCharges: true,
          roundingAdjustment: true,
          grandTotal: true,
          paidAmount: true,
          outstandingAmount: true,
          customer: { select: { name: true } },
          template: { select: { name: true } },
        },
        orderBy: { invoiceDate: 'desc' },
      }),
      prisma.payment.findMany({
        where: { status: 'COMPLETED' },
        select: { paymentMethod: true, amount: true },
      }),
    ]);

    const issued = rows.map((inv) => {
      const custom = (inv.customCustomer as Record<string, unknown> | null) || null;
      const totalTax =
        Number(inv.cgstAmount) + Number(inv.sgstAmount) + Number(inv.igstAmount) + Number(inv.utgstAmount);
      const taxMode =
        totalTax === 0
          ? 'EXEMPT_OR_ZERO'
          : Number(inv.igstAmount) > 0
          ? 'INTER_STATE_IGST'
          : Number(inv.utgstAmount) > 0
          ? 'INTRA_STATE_CGST_UTGST'
          : 'INTRA_STATE_CGST_SGST';

      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customerId,
        customerName: String(inv.customer?.name || custom?.name || 'Walk-in Customer'),
        templateName: inv.template.name,
        documentStatus: inv.documentStatus,
        paymentStatus: inv.paymentStatus,
        invoiceDate: inv.invoiceDate.toISOString().slice(0, 10),
        dueDate: inv.dueDate ? inv.dueDate.toISOString().slice(0, 10) : '',
        currencyCode: inv.currencyCode,
        paidAmount: Number(inv.paidAmount),
        outstandingAmount: Number(inv.outstandingAmount),
        breakdown: {
          taxMode,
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
          amountInWords: amountToIndianWords(Number(inv.grandTotal), inv.currencyCode),
        },
      };
    });

    const totalInvoiced = issued.reduce((s, i) => s.plus(Number(i.breakdown.grandTotal)), new Decimal(0)).toNumber();
    const totalTaxable = issued.reduce((s, i) => s.plus(Number(i.breakdown.taxableAmount)), new Decimal(0)).toNumber();
    const totalGst = issued.reduce((s, i) => s.plus(Number(i.breakdown.totalTaxAmount)), new Decimal(0)).toNumber();

    const gstMap = new Map<string, { mode: string; taxable: number; cgst: number; sgst: number; igst: number; total: number }>();
    for (const inv of issued) {
      const key = String(inv.breakdown.taxMode);
      const cur = gstMap.get(key) ?? { mode: key, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
      cur.taxable += Number(inv.breakdown.taxableAmount);
      cur.cgst += Number(inv.breakdown.cgstAmount);
      cur.sgst += Number(inv.breakdown.sgstAmount);
      cur.igst += Number(inv.breakdown.igstAmount);
      cur.total += Number(inv.breakdown.totalTaxAmount);
      gstMap.set(key, cur);
    }

    const custMap = new Map<string, { customerName: string; invoices: number; totalBilled: number; outstanding: number }>();
    for (const inv of issued) {
      const key = inv.customerId || `custom:${inv.customerName.toLowerCase()}`;
      const cur = custMap.get(key) ?? { customerName: inv.customerName, invoices: 0, totalBilled: 0, outstanding: 0 };
      cur.invoices += 1;
      cur.totalBilled += Number(inv.breakdown.grandTotal);
      cur.outstanding += inv.outstandingAmount;
      custMap.set(key, cur);
    }

    const payMap = new Map<string, { method: string; count: number; amount: number }>();
    for (const p of payments) {
      const cur = payMap.get(p.paymentMethod) ?? { method: p.paymentMethod, count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += Number(p.amount);
      payMap.set(p.paymentMethod, cur);
    }

    return {
      salesSummary: { totalInvoiced, totalTaxable, totalGst, invoiceCount: issued.length },
      gstByMode: Array.from(gstMap.values()),
      customerSummary: Array.from(custMap.values()),
      paymentSummary: Array.from(payMap.values()),
      overdueInvoices: issued.filter((i) => i.paymentStatus === 'OVERDUE'),
      allIssuedInvoices: issued,
      disclaimer: 'Operational summary only. Not an official GST return filing.',
    };
  },
};
