import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Box, CircularProgress } from '@mui/material';
import { env } from '@/config/env';
import { authService, type LoginPayload, type RegisterPayload } from '@/services/authService';
import { getMockDb } from '@/services/mockDb';
import type { PermissionCode, UserProfile } from '@/types';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  sessionExpired: boolean;
  login: (payload: LoginPayload) => Promise<UserProfile>;
  register: (payload: RegisterPayload) => Promise<UserProfile>;
  loginAsDemoRole: (userId: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  expireSession: () => void;
  refreshUserFromStore: () => void;
  updateCurrentUser: (user: UserProfile) => void;
  hasPermission: (permission: PermissionCode) => boolean;
  hasAnyPermission: (permissions: PermissionCode[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const SESSION_USER_ID_KEY = 'invoiceflow_session_user_id';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(() => {
    if (!env.useMockApi) return null;
    try {
      const savedId = localStorage.getItem(SESSION_USER_ID_KEY);
      if (savedId) {
        const db = getMockDb();
        return db.users.find((u) => u.id === savedId && u.status === 'ACTIVE') ?? null;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [hydrating, setHydrating] = useState(!env.useMockApi);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    if (env.useMockApi) return;
    let active = true;
    authService
      .refreshSession()
      .then((res) => {
        if (active && res?.user) {
          setUser(res.user);
        }
      })
      .finally(() => {
        if (active) setHydrating(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const persistSessionId = (u: UserProfile | null) => {
    if (!env.useMockApi) return;
    try {
      if (u) localStorage.setItem(SESSION_USER_ID_KEY, u.id);
      else localStorage.removeItem(SESSION_USER_ID_KEY);
    } catch {
      // ignore
    }
  };

  const login = useCallback(async (payload: LoginPayload): Promise<UserProfile> => {
    const res = await authService.login(payload);
    setUser(res.user);
    setSessionExpired(false);
    persistSessionId(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload): Promise<UserProfile> => {
    const res = await authService.register(payload);
    setUser(res.user);
    setSessionExpired(false);
    persistSessionId(res.user);
    return res.user;
  }, []);

  const loginAsDemoRole = useCallback(async (userId: string): Promise<UserProfile> => {
    const res = await authService.loginAsDemoRole(userId);
    setUser(res.user);
    setSessionExpired(false);
    persistSessionId(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
    setSessionExpired(false);
    persistSessionId(null);
  }, []);

  const expireSession = useCallback(() => {
    setUser(null);
    setSessionExpired(true);
    persistSessionId(null);
  }, []);

  const refreshUserFromStore = useCallback(() => {
    if (!user) return;
    if (!env.useMockApi) {
      authService.getMe().then(setUser).catch(() => {});
      return;
    }
    const latest = getMockDb().users.find((u) => u.id === user.id);
    if (latest) setUser(latest);
  }, [user]);

  const updateCurrentUser = useCallback((updated: UserProfile) => {
    setUser(updated);
    persistSessionId(updated);
  }, []);

  const hasPermission = useCallback(
    (permission: PermissionCode) => Boolean(user?.permissions.includes(permission)),
    [user]
  );

  const hasAnyPermission = useCallback(
    (permissions: PermissionCode[]) =>
      permissions.length === 0 || permissions.some((p) => Boolean(user?.permissions.includes(p))),
    [user]
  );

  useEffect(() => {
    if (env.useMockApi) return;
    const onRefreshed = (e: Event) => {
      const nextUser = (e as CustomEvent<UserProfile>).detail;
      if (nextUser?.id) setUser(nextUser);
    };
    window.addEventListener('invoiceflow:user-refreshed', onRefreshed);
    return () => window.removeEventListener('invoiceflow:user-refreshed', onRefreshed);
  }, []);

  useEffect(() => {
    if (!env.useMockApi) return;
    const handleStorage = () => refreshUserFromStore();
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [refreshUserFromStore]);

  if (hydrating) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        sessionExpired,
        login,
        register,
        loginAsDemoRole,
        logout,
        expireSession,
        refreshUserFromStore,
        updateCurrentUser,
        hasPermission,
        hasAnyPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
