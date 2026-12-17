import { env } from '@/config/env';
import type { CompanyProfile, DashboardMetrics, UserProfile } from '@/types';
import { httpClient } from './apiClient';
import { appendMockAudit, getMockDb, saveMockDb } from './mockDb';

export const companyService = {
  async getCompanyProfile(): Promise<CompanyProfile> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: CompanyProfile }>('/company');
      return res.data.data;
    }
    return getMockDb().company;
  },

  async updateCompanyProfile(patch: CompanyProfile, actor: UserProfile): Promise<CompanyProfile> {
    if (!env.useMockApi) {
      const res = await httpClient.put<{ data: CompanyProfile }>('/company', patch);
      return res.data.data;
    }
    const db = getMockDb();
    db.company = patch;
    appendMockAudit(db, actor, 'COMPANY_SETTINGS_UPDATED', 'COMPANY', patch.id, 'Updated company profile and invoice settings');
    saveMockDb(db);
    return db.company;
  },
};

export const dashboardService = {
  async getMetrics(
    currentUser: UserProfile,
    dateRange: { preset: string; from?: string; to?: string }
  ): Promise<DashboardMetrics> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: DashboardMetrics }>('/dashboard/metrics', { params: dateRange });
      return res.data.data;
    }
    const db = getMockDb();
    const canReadAll = currentUser.permissions.includes('invoices:read_all');
    const scopedInvoices = canReadAll
      ? db.invoices
      : db.invoices.filter((inv) => inv.createdById === currentUser.id);

    const issuedOrFinal = scopedInvoices.filter((i) => i.documentStatus === 'ISSUED' || i.documentStatus === 'FINALIZED');
    const totalInvoiceValue = issuedOrFinal.reduce((sum, i) => sum + Number(i.breakdown.grandTotal), 0);
    const paidAmount = issuedOrFinal.reduce((sum, i) => sum + i.paidAmount, 0);
    const outstandingAmount = issuedOrFinal.reduce((sum, i) => sum + i.outstandingAmount, 0);
    const overdueList = issuedOrFinal.filter((i) => i.paymentStatus === 'OVERDUE');

    const statusBuckets = ['PAID', 'PARTIALLY_PAID', 'UNPAID', 'OVERDUE'].map((st) => {
      const matching = issuedOrFinal.filter((i) => i.paymentStatus === st);
      return {
        name: st.replace('_', ' '),
        value: matching.length,
        amount: matching.reduce((s, i) => s + Number(i.breakdown.grandTotal), 0),
      };
    });

    return {
      totalInvoices: scopedInvoices.length,
      totalInvoiceValue,
      paidAmount,
      outstandingAmount,
      overdueCount: overdueList.length,
      overdueAmount: overdueList.reduce((s, i) => s + i.outstandingAmount, 0),
      draftCount: scopedInvoices.filter((i) => i.documentStatus === 'DRAFT').length,
      publishedTemplatesCount: db.templates.filter((t) => t.status === 'PUBLISHED').length,
      totalEmployeesCount: db.users.filter((u) => u.status === 'ACTIVE').length,
      monthlyTrends: [
        { month: 'Jul', invoiced: 185000, collected: 170000, gst: 28220 },
        { month: 'Aug', invoiced: 240000, collected: 215000, gst: 36610 },
        { month: 'Sep', invoiced: 210000, collected: 210000, gst: 32033 },
        { month: 'Oct', invoiced: 295000, collected: 260000, gst: 45000 },
        { month: 'Nov', invoiced: 315000, collected: 250000, gst: 48050 },
        { month: 'Dec', invoiced: Math.max(totalInvoiceValue, 265500), collected: Math.max(paidAmount, 188500), gst: 40500 },
      ],
      paymentStatusBreakdown: statusBuckets,
      recentInvoices: scopedInvoices.slice(0, 5),
      recentActivities: db.auditLogs.slice(0, 6),
    };
  },
};
