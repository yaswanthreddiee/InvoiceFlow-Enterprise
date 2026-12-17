import React, { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  Grid2 as Grid,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import BlockIcon from '@mui/icons-material/Block';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { ApiError } from '@/services/apiClient';
import { employeeService } from '@/services/employeeService';
import { DataTable, type DataTableColumn } from '@/shared/components/DataTable';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { UserProfile, UserStatus } from '@/types';
import { formatDateTime } from '@/utils/formatters';

export const EmployeesPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const canWrite = hasPermission('employees:write');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [detailTarget, setDetailTarget] = useState<UserProfile | null>(null);

  const [form, setForm] = useState({
    employeeId: '',
    name: '',
    email: '',
    mobileNumber: '',
    department: '',
    designation: '',
    roleId: 'role-emp',
    status: 'ACTIVE' as UserStatus,
  });

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: employeeService.listEmployees,
  });

  const { data: roles = [] } = useQuery({
    queryKey: ['roles'],
    queryFn: employeeService.listRoles,
  });

  const openAdd = () => {
    setEditing(null);
    setForm({
      employeeId: `EMP-${String(employees.length + 1).padStart(3, '0')}`,
      name: '',
      email: '',
      mobileNumber: '',
      department: 'Sales Billing',
      designation: 'Billing Executive',
      roleId: 'role-emp',
      status: 'ACTIVE',
    });
    setDialogOpen(true);
  };

  const openEdit = (emp: UserProfile) => {
    setEditing(emp);
    setForm({
      employeeId: emp.employeeId,
      name: emp.name,
      email: emp.email,
      mobileNumber: emp.mobileNumber,
      department: emp.department,
      designation: emp.designation,
      roleId: emp.roleId,
      status: emp.status,
    });
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      await employeeService.saveEmployee({ id: editing?.id, ...form }, user);
      await queryClient.invalidateQueries({ queryKey: ['employees'] });
      setDialogOpen(false);
      showToast(editing ? 'Employee updated' : 'Employee invited/created', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save employee', 'error');
    }
  };

  const handleToggleStatus = async (emp: UserProfile) => {
    if (!user) return;
    try {
      const next: UserStatus = emp.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await employeeService.toggleStatus(emp.id, next, user);
      await queryClient.invalidateQueries({ queryKey: ['employees'] });
      showToast(`Set ${emp.name} to ${next}`, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Status update failed', 'error');
    }
  };

  const columns: DataTableColumn<UserProfile>[] = [
    { id: 'empId', label: 'Emp ID', sortValue: (r) => r.employeeId, render: (r) => r.employeeId },
    {
      id: 'name',
      label: 'Employee',
      sortValue: (r) => r.name,
      render: (r) => (
        <Box>
          <Typography variant="body2" fontWeight={600}>{r.name}</Typography>
          <Typography variant="caption" color="text.secondary">{r.email}</Typography>
        </Box>
      ),
    },
    { id: 'dept', label: 'Department', render: (r) => `${r.department} (${r.designation})` },
    { id: 'role', label: 'Assigned Role', sortValue: (r) => r.roleName, render: (r) => r.roleName },
    { id: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { id: 'lastLogin', label: 'Last Login', render: (r) => formatDateTime(r.lastLoginAt) },
    {
      id: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <Stack direction="row" spacing={0.5} justifyContent="flex-end" onClick={(e) => e.stopPropagation()}>
          <Tooltip title="Details">
            <IconButton size="small" onClick={() => setDetailTarget(r)} aria-label="Employee details">
              <VisibilityOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          {canWrite && (
            <>
              <Tooltip title="Edit Employee">
                <IconButton size="small" onClick={() => openEdit(r)} aria-label="Edit employee">
                  <EditOutlinedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title={r.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}>
                <IconButton
                  size="small"
                  color={r.status === 'ACTIVE' ? 'error' : 'success'}
                  onClick={() => handleToggleStatus(r)}
                  aria-label="Toggle employee status"
                >
                  {r.status === 'ACTIVE' ? <BlockIcon fontSize="small" /> : <CheckCircleOutlineIcon fontSize="small" />}
                </IconButton>
              </Tooltip>
            </>
          )}
        </Stack>
      ),
    },
  ];

  return (
    <PageContainer
      title="Employee Management"
      subtitle="Invite employees, assign roles, and manage active status. Public self-registration is disabled."
      breadcrumbs={[{ label: 'Administration' }, { label: 'Employees' }]}
      actions={
        canWrite && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}>
            Add / Invite Employee
          </Button>
        )
      }
    >
      <DataTable
        rows={employees}
        columns={columns}
        getRowId={(r) => r.id}
        loading={isLoading}
        searchPlaceholder="Search employee name, ID, email, role..."
        searchFilter={(r, q) =>
          r.name.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.employeeId.toLowerCase().includes(q) ||
          r.roleName.toLowerCase().includes(q)
        }
        onRowClick={(r) => setDetailTarget(r)}
      />

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editing ? 'Edit Employee' : 'Add / Invite Employee'}</DialogTitle>
        <DialogContent>
          <Box component="form" id="emp-form" onSubmit={handleSave}>
          <Grid container spacing={2} pt={1}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField fullWidth size="small" required label="Employee ID" value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 8 }}>
              <TextField fullWidth size="small" required label="Full Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField fullWidth size="small" required type="email" label="Company Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField fullWidth size="small" label="Mobile Number" value={form.mobileNumber} onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField fullWidth size="small" label="Department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField fullWidth size="small" label="Designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField select fullWidth size="small" label="Role" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
                {roles.map((r) => (
                  <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField select fullWidth size="small" label="Account Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as UserStatus })}>
                <MenuItem value="ACTIVE">Active</MenuItem>
                <MenuItem value="INVITED">Invited</MenuItem>
                <MenuItem value="INACTIVE">Inactive</MenuItem>
              </TextField>
            </Grid>
          </Grid>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button type="submit" form="emp-form" variant="contained">Save Employee</Button>
        </DialogActions>
      </Dialog>

      <Drawer anchor="right" open={Boolean(detailTarget)} onClose={() => setDetailTarget(null)}>
        <Box sx={{ width: { xs: 320, sm: 400 }, p: 3 }}>
          <Typography variant="h6">{detailTarget?.name}</Typography>
          <Typography variant="body2" color="text.secondary" mb={2}>
            {detailTarget?.employeeId} • {detailTarget?.roleName}
          </Typography>
          <Stack spacing={1}>
            <Typography variant="body2"><strong>Email:</strong> {detailTarget?.email}</Typography>
            <Typography variant="body2"><strong>Mobile:</strong> {detailTarget?.mobileNumber}</Typography>
            <Typography variant="body2"><strong>Department:</strong> {detailTarget?.department}</Typography>
            <Typography variant="body2"><strong>Designation:</strong> {detailTarget?.designation}</Typography>
            <Typography variant="body2"><strong>Effective Permissions:</strong> {detailTarget?.permissions.length}</Typography>
          </Stack>
        </Box>
      </Drawer>
    </PageContainer>
  );
};
