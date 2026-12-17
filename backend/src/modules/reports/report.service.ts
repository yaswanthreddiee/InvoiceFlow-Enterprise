import { Decimal } from 'decimal.js';
import { getPrisma } from '../../db/prisma.js';
import type { AuthUserContext } from '../../middleware/auth.js';
import { auditService } from '../audit/audit.service.js';
import { invoiceService } from '../invoices/invoice.service.js';

export const reportService = {
  async getDashboardMetrics(user: AuthUserContext) {
    const prisma = await getPrisma();
    const invoices = await invoiceService.list(user, {});
    const issued = invoices.filter((i) => i.documentStatus === 'ISSUED' || i.documentStatus === 'FINALIZED');

    const totalInvoiceValue = issued.reduce((s, i) => s.plus(Number(i.breakdown.grandTotal)), new Decimal(0)).toNumber();
    const paidAmount = issued.reduce((s, i) => s.plus(i.paidAmount), new Decimal(0)).toNumber();
    const outstandingAmount = issued.reduce((s, i) => s.plus(i.outstandingAmount), new Decimal(0)).toNumber();
    const overdueList = issued.filter((i) => i.paymentStatus === 'OVERDUE');

    const [publishedTemplatesCount, totalEmployeesCount, recentAudits] = await Promise.all([
      prisma.template.count({ where: { status: 'PUBLISHED', deletedAt: null } }),
      prisma.user.count({ where: { status: 'ACTIVE', deletedAt: null } }),
      user.permissions.includes('audit:read')
        ? auditService.list({ page: 1, pageSize: 6 }).then((r) => r.items)
        : Promise.resolve([]),
    ]);

    const statusBuckets = ['PAID', 'PARTIALLY_PAID', 'UNPAID', 'OVERDUE'].map((st) => {
      const matching = issued.filter((i) => i.paymentStatus === st);
      return {
        name: st.replace('_', ' '),
        value: matching.length,
        amount: matching.reduce((s, i) => s + Number(i.breakdown.grandTotal), 0),
      };
    });

    const monthlyMap = new Map<string, { month: string; invoiced: number; collected: number; gst: number }>();
    for (const inv of issued) {
      const monthKey = inv.invoiceDate.slice(0, 7);
      const cur = monthlyMap.get(monthKey) ?? { month: monthKey, invoiced: 0, collected: 0, gst: 0 };
      cur.invoiced += Number(inv.breakdown.grandTotal);
      cur.collected += inv.paidAmount;
      cur.gst += Number(inv.breakdown.totalTaxAmount);
      monthlyMap.set(monthKey, cur);
    }

    return {
      totalInvoices: invoices.length,
      totalInvoiceValue,
      paidAmount,
      outstandingAmount,
      overdueCount: overdueList.length,
      overdueAmount: overdueList.reduce((s, i) => s + i.outstandingAmount, 0),
      draftCount: invoices.filter((i) => i.documentStatus === 'DRAFT').length,
      publishedTemplatesCount,
      totalEmployeesCount,
      monthlyTrends: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
      paymentStatusBreakdown: statusBuckets,
      recentInvoices: invoices.slice(0, 5),
      recentActivities: recentAudits,
    };
  },

  async getReportsBundle(user: AuthUserContext, filters: { from?: string; to?: string }) {
    const prisma = await getPrisma();
    const allInvoices = await invoiceService.list(user, {});
    const issued = allInvoices.filter((inv) => {
      if (inv.documentStatus !== 'ISSUED' && inv.documentStatus !== 'FINALIZED') return false;
      if (filters.from && inv.invoiceDate < filters.from) return false;
      if (filters.to && inv.invoiceDate > filters.to) return false;
      return true;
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

    const payments = await prisma.payment.findMany({ where: { status: 'COMPLETED' } });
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
