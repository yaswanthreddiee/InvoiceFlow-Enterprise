import { getPrisma } from '../../db/prisma.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';

export const roleService = {
  async listRoles() {
    const prisma = await getPrisma();
    const roles = await prisma.role.findMany({
      include: { rolePermissions: { where: { allowed: true }, include: { permission: true } } },
      orderBy: { createdAt: 'asc' },
    });

    return roles.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description || '',
      isSystem: r.isSystem,
      permissions: r.rolePermissions.map((rp) => rp.permission.code),
    }));
  },

  async updateRolePermissions(roleId: string, permissionCodes: string[], actorId: string) {
    const prisma = await getPrisma();
    const role = await prisma.role.findUnique({
      where: { id: roleId },
      include: { rolePermissions: { where: { allowed: true }, include: { permission: true } } },
    });
    if (!role) throw new NotFoundError('Role not found');

    if (role.code === 'COMPANY_ADMIN' && !permissionCodes.includes('roles:manage')) {
      throw new ConflictError('Company Administrator must retain roles:manage permission');
    }

    const perms = await prisma.permission.findMany({
      where: { code: { in: permissionCodes } },
    });

    const beforeCodes = role.rolePermissions.map((rp) => rp.permission.code);

    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId } }),
      prisma.rolePermission.createMany({
        data: perms.map((p) => ({ roleId, permissionId: p.id, allowed: true })),
      }),
    ]);

    await auditService.record({
      actorUserId: actorId,
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'ROLE',
      entityId: roleId,
      summary: `Updated permissions for role ${role.name}`,
      beforeState: { permissions: beforeCodes },
      afterState: { permissions: perms.map((p) => p.code) },
    });

    return {
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description || '',
      isSystem: role.isSystem,
      permissions: perms.map((p) => p.code),
    };
  },
};
