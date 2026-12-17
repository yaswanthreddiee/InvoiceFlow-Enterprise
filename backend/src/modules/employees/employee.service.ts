import { Prisma } from '@prisma/client';
import { getPrisma } from '../../db/prisma.js';
import { hashPassword, randomTokenHex, sha256Hex } from '../../shared/crypto.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';
import { formatUserProfile } from '../auth/auth.service.js';
import { notificationService } from '../notifications/notification.service.js';

export const employeeService = {
  async list(filters: { search?: string; status?: string; roleId?: string; page?: number; pageSize?: number }) {
    const prisma = await getPrisma();
    const where: Prisma.UserWhereInput = { deletedAt: null };
    if (filters.status) where.status = filters.status;
    if (filters.roleId) where.roleId = filters.roleId;
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { email: { contains: filters.search, mode: 'insensitive' } },
        { employeeId: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 50));

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.user.count({ where }),
    ]);

    const items = await Promise.all(users.map((u) => formatUserProfile(u.id)));
    return { items, total, page, pageSize };
  },

  async getById(id: string) {
    const prisma = await getPrisma();
    const user = await prisma.user.findFirst({ where: { id, deletedAt: null } });
    if (!user) throw new NotFoundError('Employee not found');
    return formatUserProfile(user.id);
  },

  async create(
    input: {
      employeeId: string;
      name: string;
      email: string;
      mobileNumber?: string;
      department?: string;
      designation?: string;
      roleId: string;
      status?: string;
      initialPassword?: string;
    },
    actorId: string
  ) {
    const prisma = await getPrisma();
    const normalizedEmail = input.email.trim().toLowerCase();

    const dup = await prisma.user.findFirst({
      where: { OR: [{ email: normalizedEmail }, { employeeId: input.employeeId }] },
    });
    if (dup) throw new ConflictError('Email or Employee ID already exists');

    const role = await prisma.role.findUnique({ where: { id: input.roleId } });
    if (!role) throw new NotFoundError('Assigned role not found');

    const rawPwd = input.initialPassword || randomTokenHex(12);
    const passwordHash = await hashPassword(rawPwd);

    const created = await prisma.user.create({
      data: {
        employeeId: input.employeeId,
        name: input.name,
        email: normalizedEmail,
        mobileNumber: input.mobileNumber ?? null,
        department: input.department ?? null,
        designation: input.designation ?? null,
        roleId: role.id,
        status: input.status || 'ACTIVE',
        emailVerified: true,
        passwordHash,
        preferences: {
          themeMode: 'light',
          accentColor: '#155EEF',
          language: 'en',
          timezone: 'Asia/Kolkata',
          notifications: { inApp: true, email: true, sms: false, whatsapp: false },
        },
      },
    });

    await auditService.record({
      actorUserId: actorId,
      action: 'EMPLOYEE_INVITED',
      entityType: 'USER',
      entityId: created.id,
      summary: `Created employee ${created.name} (${role.name})`,
      afterState: { employeeId: created.employeeId, email: created.email, role: role.code },
    });

    await notificationService.emitToUser(created.id, {
      eventType: 'EMPLOYEE_INVITED',
      title: 'Welcome to InvoiceFlow',
      message: `Your account (${created.employeeId}) has been provisioned with role ${role.name}.`,
    });

    return formatUserProfile(created.id);
  },

  async update(
    id: string,
    input: {
      employeeId?: string;
      name?: string;
      email?: string;
      mobileNumber?: string;
      department?: string;
      designation?: string;
      roleId?: string;
      status?: string;
    },
    actorId: string
  ) {
    const prisma = await getPrisma();
    const existing = await prisma.user.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Employee not found');

    if (id === actorId && input.status && input.status !== 'ACTIVE') {
      throw new ConflictError('You cannot deactivate your own active administrator account');
    }

    if (input.email) {
      const normalized = input.email.trim().toLowerCase();
      const dup = await prisma.user.findFirst({
        where: { email: normalized, id: { not: id } },
      });
      if (dup) throw new ConflictError('Email already belongs to another employee');
    }

    if (input.roleId) {
      const role = await prisma.role.findUnique({ where: { id: input.roleId } });
      if (!role) throw new NotFoundError('Role not found');
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(input.employeeId ? { employeeId: input.employeeId } : {}),
        ...(input.name ? { name: input.name } : {}),
        ...(input.email ? { email: input.email.trim().toLowerCase() } : {}),
        ...(input.mobileNumber !== undefined ? { mobileNumber: input.mobileNumber } : {}),
        ...(input.department !== undefined ? { department: input.department } : {}),
        ...(input.designation !== undefined ? { designation: input.designation } : {}),
        ...(input.roleId ? { roleId: input.roleId } : {}),
        ...(input.status ? { status: input.status } : {}),
      },
    });

    if (input.status && input.status !== 'ACTIVE') {
      await prisma.userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await auditService.record({
      actorUserId: actorId,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'USER',
      entityId: updated.id,
      summary: `Updated employee ${updated.name}`,
      beforeState: { roleId: existing.roleId, status: existing.status },
      afterState: { roleId: updated.roleId, status: updated.status },
    });

    return formatUserProfile(updated.id);
  },

  async softDelete(id: string, actorId: string) {
    const prisma = await getPrisma();
    if (id === actorId) throw new ConflictError('Cannot delete your own account');
    const existing = await prisma.user.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Employee not found');

    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { status: 'INACTIVE', deletedAt: new Date() } }),
      prisma.userSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    await auditService.record({
      actorUserId: actorId,
      action: 'EMPLOYEE_REMOVED',
      entityType: 'USER',
      entityId: id,
      summary: `Deactivated/removed employee ${existing.name}`,
    });
  },

  async initiatePasswordReset(id: string, actorId: string) {
    const prisma = await getPrisma();
    const user = await prisma.user.findFirst({ where: { id, deletedAt: null } });
    if (!user) throw new NotFoundError('Employee not found');

    const rawToken = randomTokenHex(24);
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256Hex(rawToken),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    await auditService.record({
      actorUserId: actorId,
      action: 'EMPLOYEE_PASSWORD_RESET_INITIATED',
      entityType: 'USER',
      entityId: user.id,
      summary: `Administrator triggered password reset for ${user.email}`,
    });

    return { message: `Password reset token issued for ${user.email}` };
  },
};
