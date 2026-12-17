import { Prisma } from '@prisma/client';
import { getPrisma } from '../../db/prisma.js';

export interface AuditInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  beforeState?: unknown;
  afterState?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export const auditService = {
  async record(input: AuditInput, tx?: Prisma.TransactionClient): Promise<void> {
    const db = tx ?? (await getPrisma());
    await db.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary,
        beforeState: input.beforeState !== undefined ? (input.beforeState as Prisma.InputJsonValue) : Prisma.JsonNull,
        afterState: input.afterState !== undefined ? (input.afterState as Prisma.InputJsonValue) : Prisma.JsonNull,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  },

  async list(filters: {
    entityType?: string;
    action?: string;
    actorUserId?: string;
    search?: string;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  }) {
    const prisma = await getPrisma();
    const where: Prisma.AuditLogWhereInput = {};
    if (filters.entityType && filters.entityType !== 'ALL') where.entityType = filters.entityType;
    if (filters.action) where.action = filters.action;
    if (filters.actorUserId) where.actorUserId = filters.actorUserId;
    if (filters.search) {
      where.OR = [
        { summary: { contains: filters.search, mode: 'insensitive' } },
        { action: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    if (filters.from || filters.to) {
      where.createdAt = {
        ...(filters.from ? { gte: new Date(filters.from) } : {}),
        ...(filters.to ? { lte: new Date(`${filters.to}T23:59:59Z`) } : {}),
      };
    }

    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 100));

    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { actor: { include: { role: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        actorUserId: r.actorUserId || '',
        actorName: r.actor?.name || 'System',
        actorRole: r.actor?.role.name || 'System',
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId || '',
        ipAddress: r.ipAddress || '',
        summary: r.summary,
        beforeState: r.beforeState ?? undefined,
        afterState: r.afterState ?? undefined,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    };
  },
};
