import { env } from '@/config/env';
import type { Customer, UserProfile } from '@/types';
import { ApiError, httpClient } from './apiClient';
import { appendMockAudit, getMockDb, saveMockDb } from './mockDb';

export const customerService = {
  async listCustomers(): Promise<Customer[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: Customer[] }>('/customers');
      return res.data.data;
    }
    return getMockDb().customers;
  },

  async saveCustomer(
    input: Omit<Customer, 'id' | 'totalInvoiced' | 'outstandingBalance' | 'createdAt'> & { id?: string },
    actor?: UserProfile
  ): Promise<Customer> {
    if (!env.useMockApi) {
      if (input.id) {
        const res = await httpClient.put<{ data: Customer }>(`/customers/${input.id}`, input);
        return res.data.data;
      }
      const res = await httpClient.post<{ data: Customer }>('/customers', input);
      return res.data.data;
    }

    const db = getMockDb();
    const auditActor = actor ?? db.users[0];
    if (input.id) {
      const idx = db.customers.findIndex((c) => c.id === input.id);
      if (idx === -1) throw new ApiError('Customer not found', 404);
      const updated: Customer = { ...db.customers[idx], ...input };
      db.customers[idx] = updated;
      if (auditActor) appendMockAudit(db, auditActor, 'CUSTOMER_UPDATED', 'CUSTOMER', updated.id, `Updated customer ${updated.name}`);
      saveMockDb(db);
      return updated;
    }

    const created: Customer = {
      ...input,
      id: `cust-${Date.now()}`,
      totalInvoiced: 0,
      outstandingBalance: 0,
      createdAt: new Date().toISOString(),
    };
    db.customers.unshift(created);
    if (auditActor) appendMockAudit(db, auditActor, 'CUSTOMER_CREATED', 'CUSTOMER', created.id, `Added customer ${created.name}`);
    saveMockDb(db);
    return created;
  },
};
