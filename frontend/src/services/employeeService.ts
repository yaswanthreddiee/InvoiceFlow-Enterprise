import { env } from '@/config/env';
import type { PermissionCode, RoleDefinition, UserProfile, UserStatus } from '@/types';
import { ApiError, httpClient } from './apiClient';
import { appendMockAudit, getMockDb, saveMockDb } from './mockDb';

export interface SaveEmployeeInput {
  id?: string;
  employeeId: string;
  name: string;
  email: string;
  mobileNumber: string;
  department: string;
  designation: string;
  roleId: string;
  status: UserStatus;
}

export const employeeService = {
  async listEmployees(): Promise<UserProfile[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: UserProfile[] }>('/employees');
      return res.data.data;
    }
    return getMockDb().users;
  },

  async saveEmployee(input: SaveEmployeeInput, actor: UserProfile): Promise<UserProfile> {
    if (!env.useMockApi) {
      if (input.id) {
        const res = await httpClient.put<{ data: UserProfile }>(`/employees/${input.id}`, input);
        return res.data.data;
      }
      const res = await httpClient.post<{ data: UserProfile }>('/employees', input);
      return res.data.data;
    }

    const db = getMockDb();
    const role = db.roles.find((r) => r.id === input.roleId);
    if (!role) throw new ApiError('Selected role not found', 404);

    const duplicateEmail = db.users.find(
      (u) => u.email.toLowerCase() === input.email.toLowerCase() && u.id !== input.id
    );
    if (duplicateEmail) throw new ApiError('Email already belongs to another employee', 409);

    if (input.id) {
      const idx = db.users.findIndex((u) => u.id === input.id);
      if (idx === -1) throw new ApiError('Employee not found', 404);
      const updated: UserProfile = {
        ...db.users[idx],
        ...input,
        roleCode: role.code as UserProfile['roleCode'],
        roleName: role.name,
        permissions: role.permissions,
      };
      db.users[idx] = updated;
      appendMockAudit(db, actor, 'EMPLOYEE_UPDATED', 'USER', updated.id, `Updated employee ${updated.name} (${role.name})`);
      saveMockDb(db);
      return updated;
    }

    const created: UserProfile = {
      id: `user-${Date.now()}`,
      employeeId: input.employeeId,
      name: input.name,
      email: input.email,
      mobileNumber: input.mobileNumber,
      department: input.department,
      designation: input.designation,
      roleId: role.id,
      roleCode: role.code as UserProfile['roleCode'],
      roleName: role.name,
      status: input.status,
      emailVerified: true,
      permissions: role.permissions,
      preferences: actor.preferences,
      createdAt: new Date().toISOString(),
    };
    db.users.push(created);
    appendMockAudit(db, actor, 'EMPLOYEE_INVITED', 'USER', created.id, `Invited employee ${created.name} as ${role.name}`);
    saveMockDb(db);
    return created;
  },

  async toggleStatus(userId: string, status: UserStatus, actor: UserProfile): Promise<UserProfile> {
    if (!env.useMockApi) {
      const res = await httpClient.put<{ data: UserProfile }>(`/employees/${userId}`, { status });
      return res.data.data;
    }
    const db = getMockDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new ApiError('Employee not found', 404);
    if (user.id === actor.id && status !== 'ACTIVE') {
      throw new ApiError('You cannot deactivate your own active administrator account', 409);
    }
    user.status = status;
    appendMockAudit(db, actor, 'EMPLOYEE_STATUS_CHANGED', 'USER', user.id, `Set ${user.name} status to ${status}`);
    saveMockDb(db);
    return user;
  },

  async listRoles(): Promise<RoleDefinition[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: RoleDefinition[] }>('/roles');
      return res.data.data;
    }
    return getMockDb().roles;
  },

  async updateRolePermissions(
    roleId: string,
    permissions: PermissionCode[],
    actor: UserProfile
  ): Promise<RoleDefinition> {
    if (!env.useMockApi) {
      const res = await httpClient.put<{ data: RoleDefinition }>(`/roles/${roleId}/permissions`, { permissions });
      return res.data.data;
    }
    const db = getMockDb();
    const role = db.roles.find((r) => r.id === roleId);
    if (!role) throw new ApiError('Role not found', 404);
    role.permissions = permissions;
    // Propagate updated role permissions to users in that role
    db.users.forEach((u) => {
      if (u.roleId === roleId) u.permissions = [...permissions];
    });
    appendMockAudit(db, actor, 'ROLE_PERMISSIONS_UPDATED', 'ROLE', role.id, `Updated permissions for role ${role.name}`);
    saveMockDb(db);
    return role;
  },
};
