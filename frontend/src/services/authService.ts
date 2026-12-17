import { env } from '@/config/env';
import type { UserPreferences, UserProfile } from '@/types';
import { ApiError, httpClient, setAccessToken } from './apiClient';
import { appendMockAudit, getMockDb, saveMockDb } from './mockDb';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  mobileNumber?: string;
  department?: string;
  designation?: string;
}

export interface AuthResponse {
  accessToken: string;
  user: UserProfile;
}

let inflightSessionRefresh: Promise<AuthResponse | null> | null = null;

export const authService = {
  async getAuthConfig(): Promise<{ publicSignupEnabled: boolean }> {
    if (env.useMockApi) {
      return { publicSignupEnabled: true };
    }
    try {
      const res = await httpClient.get<{ data: { publicSignupEnabled: boolean } }>('/auth/config');
      return res.data.data;
    } catch {
      return { publicSignupEnabled: env.publicSignupEnabled };
    }
  },

  async register(payload: RegisterPayload): Promise<AuthResponse> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: AuthResponse }>('/auth/register', payload);
      setAccessToken(res.data.data.accessToken);
      return res.data.data;
    }
    const db = getMockDb();
    const normalizedEmail = payload.email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      throw new ApiError('An account with this email already exists', 409, 'CONFLICT');
    }
    const empRole = db.roles.find((r) => r.code === 'EMPLOYEE') ?? db.roles[db.roles.length - 1];
    const now = new Date().toISOString();
    const created: UserProfile = {
      id: `user-${Date.now()}`,
      employeeId: `EMP-${String(db.users.length + 1).padStart(4, '0')}`,
      name: payload.name.trim(),
      email: normalizedEmail,
      mobileNumber: payload.mobileNumber?.trim() || '',
      department: payload.department?.trim() || 'Operations',
      designation: payload.designation?.trim() || 'Invoice Operator',
      roleId: empRole.id,
      roleCode: 'EMPLOYEE',
      roleName: empRole.name,
      status: 'ACTIVE',
      emailVerified: false,
      permissions: empRole.permissions,
      preferences: {
        themeMode: 'light',
        accentColor: '#155EEF',
        language: 'en',
        timezone: 'Asia/Kolkata',
        notifications: { inApp: true, email: true, sms: false, whatsapp: false },
      },
      lastLoginAt: now,
      createdAt: now,
    };
    db.users.push(created);
    appendMockAudit(db, created, 'USER_REGISTERED', 'USER', created.id, `Self-registered ${created.email}`);
    saveMockDb(db);
    const token = `mock-jwt-${created.id}`;
    setAccessToken(token);
    return { accessToken: token, user: created };
  },

  async login(payload: LoginPayload): Promise<AuthResponse> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: AuthResponse }>('/auth/login', payload);
      setAccessToken(res.data.data.accessToken);
      return res.data.data;
    }
    const db = getMockDb();
    const user = db.users.find((u) => u.email.toLowerCase() === payload.email.trim().toLowerCase());
    if (!user || !payload.password || payload.password.length < 4) {
      throw new ApiError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }
    if (user.status !== 'ACTIVE') {
      throw new ApiError('Account is inactive or pending activation. Contact Company Administrator.', 403, 'ACCOUNT_INACTIVE');
    }
    user.lastLoginAt = new Date().toISOString();
    appendMockAudit(db, user, 'LOGIN_SUCCESS', 'USER', user.id, `Signed in (Mock Demo Mode)`);
    saveMockDb(db);
    const token = `mock-jwt-${user.id}`;
    setAccessToken(token);
    return { accessToken: token, user };
  },

  async refreshSession(): Promise<AuthResponse | null> {
    if (env.useMockApi) return null;
    if (inflightSessionRefresh) return inflightSessionRefresh;
    inflightSessionRefresh = httpClient
      .post<{ data: AuthResponse }>('/auth/refresh', {})
      .then((res) => {
        setAccessToken(res.data.data.accessToken);
        return res.data.data;
      })
      .catch(() => {
        setAccessToken(null);
        return null;
      });
    try {
      return await inflightSessionRefresh;
    } finally {
      window.setTimeout(() => {
        inflightSessionRefresh = null;
      }, 200);
    }
  },

  async getMe(): Promise<UserProfile> {
    const res = await httpClient.get<{ data: UserProfile }>('/auth/me');
    return res.data.data;
  },

  async loginAsDemoRole(userId: string): Promise<AuthResponse> {
    const db = getMockDb();
    const user = db.users.find((u) => u.id === userId && u.status === 'ACTIVE');
    if (!user) throw new ApiError('Demo account not found', 404, 'NOT_FOUND');
    user.lastLoginAt = new Date().toISOString();
    saveMockDb(db);
    const token = `mock-jwt-${user.id}`;
    setAccessToken(token);
    return { accessToken: token, user };
  },

  async logout(): Promise<void> {
    if (!env.useMockApi) {
      try {
        await httpClient.post('/auth/logout');
      } finally {
        setAccessToken(null);
      }
      return;
    }
    setAccessToken(null);
  },

  async forgotPassword(email: string): Promise<{ message: string }> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: { message: string } }>('/auth/forgot-password', { email });
      return res.data.data;
    }
    return {
      message: `If ${email} is registered as an active employee, password reset instructions have been queued.`,
    };
  },

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: { message: string } }>('/auth/reset-password', { token, newPassword });
      return res.data.data;
    }
    if (!token || newPassword.length < 8) {
      throw new ApiError('Invalid reset token or password too short', 422, 'VALIDATION_ERROR');
    }
    return { message: 'Password updated successfully. You may now sign in.' };
  },

  async updateMyProfile(userId: string, patch: Partial<Pick<UserProfile, 'name' | 'mobileNumber' | 'preferences'>>): Promise<UserProfile> {
    if (!env.useMockApi) {
      const res = await httpClient.put<{ data: UserProfile }>('/auth/me', patch);
      return res.data.data;
    }
    const db = getMockDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new ApiError('User not found', 404);
    if (patch.name) user.name = patch.name;
    if (patch.mobileNumber !== undefined) user.mobileNumber = patch.mobileNumber;
    if (patch.preferences) {
      user.preferences = { ...user.preferences, ...patch.preferences } as UserPreferences;
    }
    saveMockDb(db);
    return user;
  },

  async changePassword(_userId: string, currentPassword: string, newPassword: string): Promise<void> {
    if (!env.useMockApi) {
      await httpClient.post('/auth/change-password', { currentPassword, newPassword });
      return;
    }
    if (!currentPassword || newPassword.length < 8) {
      throw new ApiError('Current password required and new password must be >= 8 characters', 422);
    }
  },
};
