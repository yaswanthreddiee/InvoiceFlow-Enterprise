import { env } from '@/config/env';
import type { Product, UserProfile } from '@/types';
import { ApiError, httpClient } from './apiClient';
import { appendMockAudit, getMockDb, saveMockDb } from './mockDb';

export const productService = {
  async listProducts(actor: UserProfile): Promise<Product[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: Product[] }>('/products');
      return res.data.data;
    }
    const canSeeCost = actor.permissions.includes('products:read_cost');
    return getMockDb().products.map((p) => {
      if (canSeeCost) return p;
      const { costPrice: _hidden, ...rest } = p;
      return rest;
    });
  },

  async saveProduct(
    input: Omit<Product, 'id' | 'createdAt'> & { id?: string },
    actor: UserProfile
  ): Promise<Product> {
    if (!env.useMockApi) {
      if (input.id) {
        const res = await httpClient.put<{ data: Product }>(`/products/${input.id}`, input);
        return res.data.data;
      }
      const res = await httpClient.post<{ data: Product }>('/products', input);
      return res.data.data;
    }

    const db = getMockDb();
    if (input.id) {
      const idx = db.products.findIndex((p) => p.id === input.id);
      if (idx === -1) throw new ApiError('Product not found', 404);
      const updated: Product = { ...db.products[idx], ...input };
      db.products[idx] = updated;
      appendMockAudit(db, actor, 'PRODUCT_UPDATED', 'PRODUCT', updated.id, `Updated product ${updated.name}`);
      saveMockDb(db);
      return updated;
    }

    const created: Product = {
      ...input,
      id: `prod-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    db.products.unshift(created);
    appendMockAudit(db, actor, 'PRODUCT_CREATED', 'PRODUCT', created.id, `Created product ${created.name}`);
    saveMockDb(db);
    return created;
  },
};
