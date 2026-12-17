import React, { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  Grid2 as Grid,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import ArchiveOutlinedIcon from '@mui/icons-material/ArchiveOutlined';
import UnarchiveOutlinedIcon from '@mui/icons-material/UnarchiveOutlined';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { INDIAN_STATES } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { ApiError } from '@/services/apiClient';
import { customerService } from '@/services/customerService';
import { invoiceService } from '@/services/invoiceService';
import { DataTable, type DataTableColumn } from '@/shared/components/DataTable';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { Customer } from '@/types';
import { formatCurrency, formatDate } from '@/utils/formatters';

export const CustomersPage: React.FC = () => {
  const { user, hasPermission, refreshUserFromStore } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [detailTarget, setDetailTarget] = useState<Customer | null>(null);

  const [formState, setFormState] = useState({
    customerCode: '',
    name: '',
    customerType: 'B2B' as Customer['customerType'],
    email: '',
    mobileNumber: '',
    gstin: '',
    pan: '',
    billingAddress: '',
    shippingAddress: '',
    stateCode: '29',
    pinCode: '',
    notes: '',
  });

  const { data: customers = [], isLoading } = useQuery({
    queryKey: ['customers'],
    queryFn: customerService.listCustomers,
  });

  const { data: invoices = [] } = useQuery({
    queryKey: ['invoices', user?.id],
    queryFn: () => invoiceService.listInvoices(user!),
    enabled: Boolean(user),
  });

  const openAdd = () => {
    setEditing(null);
    setFormState({
      customerCode: `CUST-${customers.length + 101}`,
      name: '',
      customerType: 'B2B',
      email: '',
      mobileNumber: '',
      gstin: '',
      pan: '',
      billingAddress: '',
      shippingAddress: '',
      stateCode: '29',
      pinCode: '',
      notes: '',
    });
    setDialogOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setFormState({
      customerCode: c.customerCode,
      name: c.name,
      customerType: c.customerType,
      email: c.email,
      mobileNumber: c.mobileNumber,
      gstin: c.gstin || '',
      pan: c.pan || '',
      billingAddress: c.billingAddress,
      shippingAddress: c.shippingAddress || '',
      stateCode: c.stateCode,
      pinCode: c.pinCode,
      notes: c.notes || '',
    });
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
    if (formState.gstin.trim() && !gstinRegex.test(formState.gstin.trim())) {
      showToast('Invalid 15-character GSTIN format', 'error');
      return;
    }
    if (formState.pan.trim() && !panRegex.test(formState.pan.trim())) {
      showToast('Invalid 10-character PAN format', 'error');
      return;
    }
    const stateMeta = INDIAN_STATES.find((s) => s.code === formState.stateCode);
    try {
      await customerService.saveCustomer(
        {
          id: editing?.id,
          ...formState,
          stateName: stateMeta?.name || 'Karnataka',
          isArchived: editing?.isArchived ?? false,
        },
        user
      );
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
      setDialogOpen(false);
      showToast(editing ? 'Customer updated' : 'Customer created', 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) refreshUserFromStore();
      showToast(err instanceof ApiError ? err.message : 'Unable to save customer', 'error');
    }
  };

  const handleToggleArchive = async (c: Customer) => {
    if (!user) return;
    try {
      await customerService.saveCustomer({ ...c, isArchived: !c.isArchived }, user);
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
      showToast(c.isArchived ? `Restored ${c.name}` : `Archived ${c.name}`, 'info');
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) refreshUserFromStore();
      showToast(err instanceof ApiError ? err.message : 'Unable to update customer status', 'error');
    }
  };

  const columns: DataTableColumn<Customer>[] = [
    { id: 'code', label: 'Code', sortValue: (r) => r.customerCode, render: (r) => r.customerCode },
    {
      id: 'name',
      label: 'Customer Name',
      sortValue: (r) => r.name,
      render: (r) => (
        <Box>
          <Typography variant="body2" fontWeight={600}>{r.name}</Typography>
          <Typography variant="caption" color="text.secondary">{r.email}</Typography>
        </Box>
      ),
    },
    { id: 'type', label: 'Type', render: (r) => r.customerType },
    { id: 'gstin', label: 'GSTIN', render: (r) => r.gstin || 'Unregistered' },
    { id: 'state', label: 'State', render: (r) => `${r.stateName} (${r.stateCode})` },
    {
      id: 'outstanding',
      label: 'Outstanding',
      align: 'right',
      sortValue: (r) => r.outstandingBalance,
      render: (r) => (
        <Typography variant="body2" fontWeight={600} color={r.outstandingBalance > 0 ? 'warning.main' : 'text.primary'}>
          {formatCurrency(r.outstandingBalance)}
        </Typography>
      ),
    },
    {
      id: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <Stack direction="row" spacing={0.5} justifyContent="flex-end" onClick={(e) => e.stopPropagation()}>
          <IconButton size="small" onClick={() => setDetailTarget(r)} aria-label="View customer details">
            <VisibilityOutlinedIcon fontSize="small" />
          </IconButton>
          {hasPermission('customers:write') && (
            <>
              <IconButton size="small" onClick={() => openEdit(r)} aria-label="Edit customer">
                <EditOutlinedIcon fontSize="small" />
              </IconButton>
              <IconButton
                size="small"
                color={r.isArchived ? 'primary' : 'default'}
                onClick={() => handleToggleArchive(r)}
                aria-label={r.isArchived ? 'Restore customer' : 'Archive customer'}
              >
                {r.isArchived ? <UnarchiveOutlinedIcon fontSize="small" /> : <ArchiveOutlinedIcon fontSize="small" />}
              </IconButton>
            </>
          )}
        </Stack>
      ),
    },
  ];

  const customerInvoices = detailTarget
    ? invoices.filter((i) => i.customerId === detailTarget.id)
    : [];

  return (
    <PageContainer
      title="Customers"
      subtitle="Maintain customer billing/shipping records, GSTIN details, and outstanding balances for invoice autofill."
      breadcrumbs={[{ label: 'Customers' }]}
      actions={
        hasPermission('customers:write') && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}>
            Add Customer
          </Button>
        )
      }
    >
      <DataTable
        rows={customers}
        columns={columns}
        getRowId={(r) => r.id}
        loading={isLoading}
        searchPlaceholder="Search customer name, GSTIN, email..."
        searchFilter={(r, q) =>
          r.name.toLowerCase().includes(q) ||
          (r.gstin || '').toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q)
        }
        onRowClick={(r) => setDetailTarget(r)}
      />

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editing ? 'Edit Customer' : 'Add Customer'}</DialogTitle>
        <DialogContent>
          <Box component="form" id="customer-form" onSubmit={handleSave}>
          <Grid container spacing={2} pt={1}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField fullWidth size="small" required label="Customer Code" value={formState.customerCode} onChange={(e) => setFormState({ ...formState, customerCode: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 5 }}>
              <TextField fullWidth size="small" required label="Customer / Business Name" value={formState.name} onChange={(e) => setFormState({ ...formState, name: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 3 }}>
              <TextField select fullWidth size="small" label="Customer Type" value={formState.customerType} onChange={(e) => setFormState({ ...formState, customerType: e.target.value as Customer['customerType'] })}>
                <MenuItem value="B2B">B2B (Registered)</MenuItem>
                <MenuItem value="B2C">B2C (Individual)</MenuItem>
                <MenuItem value="EXPORT">Export</MenuItem>
                <MenuItem value="GOVERNMENT">Government</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField fullWidth size="small" type="email" label="Email" value={formState.email} onChange={(e) => setFormState({ ...formState, email: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField fullWidth size="small" label="Mobile Number" value={formState.mobileNumber} onChange={(e) => setFormState({ ...formState, mobileNumber: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField fullWidth size="small" label="GSTIN" value={formState.gstin} onChange={(e) => setFormState({ ...formState, gstin: e.target.value.toUpperCase() })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField fullWidth size="small" label="PAN" value={formState.pan} onChange={(e) => setFormState({ ...formState, pan: e.target.value.toUpperCase() })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField select fullWidth size="small" label="State" value={formState.stateCode} onChange={(e) => setFormState({ ...formState, stateCode: e.target.value })}>
                {INDIAN_STATES.map((s) => (
                  <MenuItem key={s.code} value={s.code}>{s.code} — {s.name}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField fullWidth size="small" required label="PIN Code" value={formState.pinCode} onChange={(e) => setFormState({ ...formState, pinCode: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField fullWidth size="small" required multiline rows={2} label="Billing Address" value={formState.billingAddress} onChange={(e) => setFormState({ ...formState, billingAddress: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField fullWidth size="small" multiline rows={2} label="Shipping Address (Optional)" value={formState.shippingAddress} onChange={(e) => setFormState({ ...formState, shippingAddress: e.target.value })} />
            </Grid>
          </Grid>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button type="submit" form="customer-form" variant="contained">Save Customer</Button>
        </DialogActions>
      </Dialog>

      <Drawer anchor="right" open={Boolean(detailTarget)} onClose={() => setDetailTarget(null)}>
        <Box sx={{ width: { xs: 320, sm: 440 }, p: 3 }}>
          <Typography variant="h6">{detailTarget?.name}</Typography>
          <Typography variant="body2" color="text.secondary" mb={2}>
            {detailTarget?.customerCode} • {detailTarget?.gstin || 'No GSTIN'}
          </Typography>
          <Typography variant="body2"><strong>Billing:</strong> {detailTarget?.billingAddress}</Typography>
          <Typography variant="body2" mt={1}>
            <strong>Outstanding Balance:</strong> {formatCurrency(detailTarget?.outstandingBalance ?? 0)}
          </Typography>
          <Divider sx={{ my: 2 }} />
          <Typography variant="subtitle2" mb={1.5}>Customer Invoice History ({customerInvoices.length})</Typography>
          <Stack spacing={1.25}>
            {customerInvoices.map((inv) => (
              <Box key={inv.id} sx={{ p: 1.5, border: 1, borderColor: 'divider', borderRadius: 1.5 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="body2" fontWeight={700}>{inv.invoiceNumber || 'DRAFT'}</Typography>
                  <StatusBadge status={inv.paymentStatus} />
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {formatDate(inv.invoiceDate)} • Total: {formatCurrency(inv.breakdown.grandTotal)}
                </Typography>
              </Box>
            ))}
          </Stack>
        </Box>
      </Drawer>
    </PageContainer>
  );
};
