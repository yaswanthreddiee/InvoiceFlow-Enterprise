import React from 'react';
import {
  Alert,
  Card,
  Checkbox,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSION_CATALOG } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { ApiError } from '@/services/apiClient';
import { employeeService } from '@/services/employeeService';
import type { PermissionCode, RoleDefinition } from '@/types';

export const RolesPermissionsPage: React.FC = () => {
  const { user, refreshUserFromStore } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const { data: roles = [] } = useQuery({
    queryKey: ['roles'],
    queryFn: employeeService.listRoles,
  });

  const handleToggle = async (role: RoleDefinition, permCode: PermissionCode) => {
    if (!user) return;
    if (role.code === 'COMPANY_ADMIN' && permCode === 'roles:manage') {
      showToast('Company Administrator must retain role management access', 'warning');
      return;
    }
    const exists = role.permissions.includes(permCode);
    const next = exists
      ? role.permissions.filter((p) => p !== permCode)
      : [...role.permissions, permCode];
    try {
      await employeeService.updateRolePermissions(role.id, next, user);
      await queryClient.invalidateQueries({ queryKey: ['roles'] });
      await queryClient.invalidateQueries({ queryKey: ['employees'] });
      refreshUserFromStore();
      showToast(`Updated ${role.name} permission (${permCode})`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to update role permissions', 'error');
    }
  };

  return (
    <PageContainer
      title="Roles & Configurable Permissions"
      subtitle="Configure module and action permissions per role. Backend APIs enforce these permissions on every request."
      breadcrumbs={[{ label: 'Administration' }, { label: 'Roles & Permissions' }]}
    >
      <Alert severity="info" sx={{ mb: 2.5 }}>
        Changes update the role permission matrix immediately in mock mode; in production, backend RBAC middleware enforces these grants server-side.
      </Alert>

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ minWidth: 160 }}>Module</TableCell>
                <TableCell sx={{ minWidth: 220 }}>Permission Action</TableCell>
                {roles.map((r) => (
                  <TableCell key={r.id} align="center" sx={{ minWidth: 130 }}>
                    {r.name}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {PERMISSION_CATALOG.map((p) => (
                <TableRow key={p.code} hover>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600}>{p.module}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{p.action}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      <code>{p.code}</code> — {p.description}
                    </Typography>
                  </TableCell>
                  {roles.map((r) => (
                    <TableCell key={r.id} align="center">
                      <Checkbox
                        size="small"
                        checked={r.permissions.includes(p.code)}
                        onChange={() => handleToggle(r, p.code)}
                        inputProps={{ 'aria-label': `${r.name} ${p.code}` }}
                      />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>
    </PageContainer>
  );
};
