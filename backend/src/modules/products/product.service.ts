import { Prisma } from '@prisma/client';
import { getPrisma } from '../../db/prisma.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';

export const productService = {
  async list(filters: { search?: string; includeInactive?: boolean }, includeCost: boolean) {
    const prisma = await getPrisma();
    const where: Prisma.ProductWhereInput = {
      deletedAt: null,
      ...(filters.includeInactive ? {} : { isActive: true }),
    };
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { sku: { contains: filters.search, mode: 'insensitive' } },
        { hsnSac: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const rows = await prisma.product.findMany({ where, orderBy: { createdAt: 'desc' } });
    return rows.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      description: p.description || '',
      hsnSac: p.hsnSac,
      category: p.category,
      unit: p.unit,
      sellingPrice: Number(p.sellingPrice),
      ...(includeCost && p.costPrice !== null ? { costPrice: Number(p.costPrice) } : {}),
      gstRate: Number(p.gstRate),
      taxPreference: p.taxPreference,
      defaultDiscountPercent: Number(p.defaultDiscountPercent),
      isActive: p.isActive,
      createdAt: p.createdAt.toISOString(),
    }));
  },

  async create(
    input: {
      sku: string;
      name: string;
      description?: string;
      hsnSac: string;
      category: string;
      unit: string;
      sellingPrice: number;
      costPrice?: number;
      gstRate: number;
      taxPreference?: string;
      defaultDiscountPercent?: number;
      isActive?: boolean;
    },
    actorId: string,
    includeCost: boolean
  ) {
    const prisma = await getPrisma();
    const dup = await prisma.product.findUnique({ where: { sku: input.sku } });
    if (dup) throw new ConflictError(`SKU "${input.sku}" already exists`);

    const created = await prisma.product.create({
      data: {
        sku: input.sku,
        name: input.name,
        description: input.description || '',
        hsnSac: input.hsnSac,
        category: input.category,
        unit: input.unit,
        sellingPrice: input.sellingPrice,
        costPrice: input.costPrice ?? null,
        gstRate: input.gstRate,
        taxPreference: input.taxPreference || 'TAXABLE',
        defaultDiscountPercent: input.defaultDiscountPercent ?? 0,
        isActive: input.isActive ?? true,
      },
    });

    await auditService.record({
      actorUserId: actorId,
      action: 'PRODUCT_CREATED',
      entityType: 'PRODUCT',
      entityId: created.id,
      summary: `Created product ${created.name} (${created.sku})`,
    });

    return {
      id: created.id,
      sku: created.sku,
      name: created.name,
      description: created.description || '',
      hsnSac: created.hsnSac,
      category: created.category,
      unit: created.unit,
      sellingPrice: Number(created.sellingPrice),
      ...(includeCost && created.costPrice !== null ? { costPrice: Number(created.costPrice) } : {}),
      gstRate: Number(created.gstRate),
      taxPreference: created.taxPreference,
      defaultDiscountPercent: Number(created.defaultDiscountPercent),
      isActive: created.isActive,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async update(id: string, input: Record<string, unknown>, actorId: string, includeCost: boolean) {
    const prisma = await getPrisma();
    const existing = await prisma.product.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Product not found');

    const updated = await prisma.product.update({
      where: { id },
      data: {
        ...(input.sku ? { sku: String(input.sku) } : {}),
        ...(input.name ? { name: String(input.name) } : {}),
        ...(input.description !== undefined ? { description: String(input.description) } : {}),
        ...(input.hsnSac ? { hsnSac: String(input.hsnSac) } : {}),
        ...(input.category ? { category: String(input.category) } : {}),
        ...(input.unit ? { unit: String(input.unit) } : {}),
        ...(input.sellingPrice !== undefined ? { sellingPrice: Number(input.sellingPrice) } : {}),
        ...(input.costPrice !== undefined ? { costPrice: Number(input.costPrice) } : {}),
        ...(input.gstRate !== undefined ? { gstRate: Number(input.gstRate) } : {}),
        ...(input.taxPreference ? { taxPreference: String(input.taxPreference) } : {}),
        ...(input.defaultDiscountPercent !== undefined ? { defaultDiscountPercent: Number(input.defaultDiscountPercent) } : {}),
        ...(input.isActive !== undefined ? { isActive: Boolean(input.isActive) } : {}),
      },
    });

    await auditService.record({
      actorUserId: actorId,
      action: 'PRODUCT_UPDATED',
      entityType: 'PRODUCT',
      entityId: id,
      summary: `Updated product ${updated.name}`,
    });

    return {
      id: updated.id,
      sku: updated.sku,
      name: updated.name,
      description: updated.description || '',
      hsnSac: updated.hsnSac,
      category: updated.category,
      unit: updated.unit,
      sellingPrice: Number(updated.sellingPrice),
      ...(includeCost && updated.costPrice !== null ? { costPrice: Number(updated.costPrice) } : {}),
      gstRate: Number(updated.gstRate),
      taxPreference: updated.taxPreference,
      defaultDiscountPercent: Number(updated.defaultDiscountPercent),
      isActive: updated.isActive,
      createdAt: updated.createdAt.toISOString(),
    };
  },
};
