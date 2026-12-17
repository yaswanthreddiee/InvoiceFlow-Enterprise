import { Prisma } from '@prisma/client';
import { getPrisma } from '../../db/prisma.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';

export const customerService = {
  async list(filters: { search?: string; includeArchived?: boolean }) {
    const prisma = await getPrisma();
    const where: Prisma.CustomerWhereInput = {
      deletedAt: null,
      ...(filters.includeArchived ? {} : { isArchived: false }),
    };
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { customerCode: { contains: filters.search, mode: 'insensitive' } },
        { gstin: { contains: filters.search, mode: 'insensitive' } },
        { email: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const customers = await prisma.customer.findMany({
      where,
      include: {
        invoices: {
          where: { documentStatus: { in: ['ISSUED', 'FINALIZED'] } },
          select: { grandTotal: true, outstandingAmount: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return customers.map((c) => ({
      id: c.id,
      customerCode: c.customerCode,
      name: c.name,
      customerType: c.customerType,
      email: c.email || '',
      mobileNumber: c.mobileNumber || '',
      gstin: c.gstin ?? undefined,
      pan: c.pan ?? undefined,
      billingAddress: c.billingAddress,
      shippingAddress: c.shippingAddress ?? undefined,
      stateCode: c.stateCode,
      stateName: c.stateName,
      pinCode: c.pinCode,
      notes: c.notes ?? undefined,
      isArchived: c.isArchived,
      totalInvoiced: c.invoices.reduce((s, i) => s + Number(i.grandTotal), 0),
      outstandingBalance: c.invoices.reduce((s, i) => s + Number(i.outstandingAmount), 0),
      createdAt: c.createdAt.toISOString(),
    }));
  },

  async getById(id: string) {
    const prisma = await getPrisma();
    const c = await prisma.customer.findFirst({
      where: { id, deletedAt: null },
      include: {
        invoices: {
          orderBy: { invoiceDate: 'desc' },
          take: 50,
        },
      },
    });
    if (!c) throw new NotFoundError('Customer not found');
    return {
      id: c.id,
      customerCode: c.customerCode,
      name: c.name,
      customerType: c.customerType,
      email: c.email || '',
      mobileNumber: c.mobileNumber || '',
      gstin: c.gstin ?? undefined,
      pan: c.pan ?? undefined,
      billingAddress: c.billingAddress,
      shippingAddress: c.shippingAddress ?? undefined,
      stateCode: c.stateCode,
      stateName: c.stateName,
      pinCode: c.pinCode,
      notes: c.notes ?? undefined,
      isArchived: c.isArchived,
      createdAt: c.createdAt.toISOString(),
      invoices: c.invoices,
    };
  },

  async create(
    input: {
      customerCode: string;
      name: string;
      customerType: string;
      email?: string;
      mobileNumber?: string;
      gstin?: string;
      pan?: string;
      billingAddress: string;
      shippingAddress?: string;
      stateCode: string;
      stateName: string;
      pinCode: string;
      notes?: string;
    },
    actorId: string
  ) {
    const prisma = await getPrisma();
    const dup = await prisma.customer.findUnique({ where: { customerCode: input.customerCode } });
    if (dup) throw new ConflictError(`Customer code "${input.customerCode}" already exists`);

    const created = await prisma.customer.create({
      data: {
        customerCode: input.customerCode,
        name: input.name,
        customerType: input.customerType,
        email: input.email || null,
        mobileNumber: input.mobileNumber || null,
        gstin: input.gstin || null,
        pan: input.pan || null,
        billingAddress: input.billingAddress,
        shippingAddress: input.shippingAddress || null,
        stateCode: input.stateCode,
        stateName: input.stateName,
        pinCode: input.pinCode,
        notes: input.notes || null,
      },
    });

    await auditService.record({
      actorUserId: actorId,
      action: 'CUSTOMER_CREATED',
      entityType: 'CUSTOMER',
      entityId: created.id,
      summary: `Created customer ${created.name}`,
    });

    return { ...created, totalInvoiced: 0, outstandingBalance: 0, createdAt: created.createdAt.toISOString() };
  },

  async update(
    id: string,
    input: Partial<{
      customerCode: string;
      name: string;
      customerType: string;
      email: string;
      mobileNumber: string;
      gstin: string;
      pan: string;
      billingAddress: string;
      shippingAddress: string;
      stateCode: string;
      stateName: string;
      pinCode: string;
      notes: string;
      isArchived: boolean;
    }>,
    actorId: string
  ) {
    const prisma = await getPrisma();
    const existing = await prisma.customer.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Customer not found');

    const updated = await prisma.customer.update({
      where: { id },
      data: {
        ...(input.customerCode ? { customerCode: input.customerCode } : {}),
        ...(input.name ? { name: input.name } : {}),
        ...(input.customerType ? { customerType: input.customerType } : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.mobileNumber !== undefined ? { mobileNumber: input.mobileNumber || null } : {}),
        ...(input.gstin !== undefined ? { gstin: input.gstin || null } : {}),
        ...(input.pan !== undefined ? { pan: input.pan || null } : {}),
        ...(input.billingAddress ? { billingAddress: input.billingAddress } : {}),
        ...(input.shippingAddress !== undefined ? { shippingAddress: input.shippingAddress || null } : {}),
        ...(input.stateCode ? { stateCode: input.stateCode } : {}),
        ...(input.stateName ? { stateName: input.stateName } : {}),
        ...(input.pinCode ? { pinCode: input.pinCode } : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
      },
    });

    await auditService.record({
      actorUserId: actorId,
      action: input.isArchived ? 'CUSTOMER_ARCHIVED' : 'CUSTOMER_UPDATED',
      entityType: 'CUSTOMER',
      entityId: id,
      summary: `${input.isArchived ? 'Archived' : 'Updated'} customer ${updated.name}`,
    });

    return { ...updated, totalInvoiced: 0, outstandingBalance: 0, createdAt: updated.createdAt.toISOString() };
  },
};
