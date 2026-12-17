import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import type { PermissionCode } from '@/types';

export const PermissionGate: React.FC<{
  permissions: PermissionCode[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}> = ({ permissions, fallback = null, children }) => {
  const { hasAnyPermission } = useAuth();
  return hasAnyPermission(permissions) ? <>{children}</> : <>{fallback}</>;
};

export const ProtectedRoute: React.FC<{ requiredPermissions?: PermissionCode[] }> = ({
  requiredPermissions = [],
}) => {
  const { isAuthenticated, sessionExpired, hasAnyPermission } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    if (sessionExpired) {
      return <Navigate to="/session-expired" replace />;
    }
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (requiredPermissions.length > 0 && !hasAnyPermission(requiredPermissions)) {
    return <Navigate to="/access-denied" replace />;
  }

  return <Outlet />;
};
