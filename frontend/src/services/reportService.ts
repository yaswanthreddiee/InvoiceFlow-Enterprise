import { env } from '@/config/env';
import type { AppNotification, AuditLogEntry, InvoiceRecord } from '@/types';
import { httpClient } from './apiClient';
import { getMockDb, saveMockDb } from './mockDb';

export interface ReportFilters {
  from?: string;
  to?: string;
}

export interface ReportsBundle {
  salesSummary: { totalInvoiced: number; totalTaxable: number; totalGst: number; invoiceCount: number };
  gstByMode: Array<{ mode: string; taxable: number; cgst: number; sgst: number; igst: number; total: number }>;
  customerSummary: Array<{ customerName: string; invoices: number; totalBilled: number; outstanding: number }>;
  paymentSummary: Array<{ method: string; count: number; amount: number }>;
  overdueInvoices: InvoiceRecord[];
  allIssuedInvoices: InvoiceRecord[];
}

export const reportService = {
  async getReportsBundle(filters: ReportFilters): Promise<ReportsBundle> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: ReportsBundle }>('/reports/sales', { params: filters });
      return res.data.data;
    }
    const db = getMockDb();
    const issued = db.invoices.filter((inv) => {
      if (inv.documentStatus !== 'ISSUED' && inv.documentStatus !== 'FINALIZED') return false;
      if (filters.from && inv.invoiceDate < filters.from) return false;
      if (filters.to && inv.invoiceDate > filters.to) return false;
      return true;
    });

    const totalInvoiced = issued.reduce((s, i) => s + Number(i.breakdown.grandTotal), 0);
    const totalTaxable = issued.reduce((s, i) => s + Number(i.breakdown.taxableAmount), 0);
    const totalGst = issued.reduce((s, i) => s + Number(i.breakdown.totalTaxAmount), 0);

    const gstMap = new Map<string, { mode: string; taxable: number; cgst: number; sgst: number; igst: number; total: number }>();
    for (const inv of issued) {
      const key = inv.breakdown.taxMode;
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
      const custKey = inv.customerId || `custom:${inv.customerName.toLowerCase()}`;
      const cur = custMap.get(custKey) ?? { customerName: inv.customerName, invoices: 0, totalBilled: 0, outstanding: 0 };
      cur.invoices += 1;
      cur.totalBilled += Number(inv.breakdown.grandTotal);
      cur.outstanding += inv.outstandingAmount;
      custMap.set(custKey, cur);
    }

    const payMap = new Map<string, { method: string; count: number; amount: number }>();
    for (const p of db.payments) {
      const cur = payMap.get(p.paymentMethod) ?? { method: p.paymentMethod, count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += p.amount;
      payMap.set(p.paymentMethod, cur);
    }

    return {
      salesSummary: { totalInvoiced, totalTaxable, totalGst, invoiceCount: issued.length },
      gstByMode: Array.from(gstMap.values()),
      customerSummary: Array.from(custMap.values()),
      paymentSummary: Array.from(payMap.values()),
      overdueInvoices: issued.filter((i) => i.paymentStatus === 'OVERDUE'),
      allIssuedInvoices: issued,
    };
  },
};

export const notificationService = {
  async listNotifications(): Promise<AppNotification[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: AppNotification[] }>('/notifications');
      return res.data.data;
    }
    return getMockDb().notifications;
  },

  async markAsRead(id: string): Promise<void> {
    if (!env.useMockApi) {
      await httpClient.patch(`/notifications/${id}/read`);
      return;
    }
    const db = getMockDb();
    const n = db.notifications.find((item) => item.id === id);
    if (n) {
      n.isRead = true;
      saveMockDb(db);
    }
  },

  async markAllRead(): Promise<void> {
    if (!env.useMockApi) {
      await httpClient.post('/notifications/read-all');
      return;
    }
    const db = getMockDb();
    db.notifications.forEach((n) => {
      n.isRead = true;
    });
    saveMockDb(db);
  },
};

export const auditService = {
  async listAuditLogs(): Promise<AuditLogEntry[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: AuditLogEntry[] }>('/audit-logs');
      return res.data.data;
    }
    return getMockDb().auditLogs;
  },
};
