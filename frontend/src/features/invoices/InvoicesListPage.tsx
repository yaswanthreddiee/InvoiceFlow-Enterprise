import React, { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import TimelineIcon from '@mui/icons-material/Timeline';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { invoiceService } from '@/services/invoiceService';
import { DataTable, type DataTableColumn } from '@/shared/components/DataTable';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { InvoiceRecord } from '@/types';
import { formatCurrency, formatDate, formatDateTime } from '@/utils/formatters';

export const InvoicesListPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [filterTab, setFilterTab] = useState<string>('ALL');
  const [activityTarget, setActivityTarget] = useState<InvoiceRecord | null>(null);

  const { data: invoices = [], isLoading, error, refetch } = useQuery({
    queryKey: ['invoices', user?.id],
    queryFn: () => invoiceService.listInvoices(user!),
    enabled: Boolean(user),
  });

  const filteredRows = useMemo(() => {
    switch (filterTab) {
      case 'DRAFT':
        return invoices.filter((i) => i.documentStatus === 'DRAFT');
      case 'ISSUED':
        return invoices.filter((i) => i.documentStatus === 'ISSUED' || i.documentStatus === 'FINALIZED');
      case 'PAID':
        return invoices.filter((i) => i.paymentStatus === 'PAID');
      case 'PARTIAL':
        return invoices.filter((i) => i.paymentStatus === 'PARTIALLY_PAID');
      case 'UNPAID':
        return invoices.filter((i) => i.documentStatus !== 'DRAFT' && i.paymentStatus === 'UNPAID');
      case 'OVERDUE':
        return invoices.filter((i) => i.paymentStatus === 'OVERDUE');
      default:
        return invoices;
    }
  }, [invoices, filterTab]);

  const handleDuplicate = async (inv: InvoiceRecord) => {
    if (!user) return;
    const copy = await invoiceService.duplicateInvoice(inv.id, user);
    await queryClient.invalidateQueries({ queryKey: ['invoices'] });
    showToast('Duplicated as a new draft invoice', 'success');
    navigate(`/invoices/${copy.id}/edit`);
  };

  const columns: DataTableColumn<InvoiceRecord>[] = [
    {
      id: 'number',
      label: 'Invoice #',
      sortValue: (r) => r.invoiceNumber || 'DRAFT',
      render: (r) => (
        <Box>
          <Typography variant="body2" fontWeight={700}>
            {r.invoiceNumber || 'DRAFT'}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {r.templateName}
          </Typography>
        </Box>
      ),
    },
    {
      id: 'customer',
      label: 'Customer',
      sortValue: (r) => r.customerName,
      render: (r) => r.customerName,
    },
    {
      id: 'date',
      label: 'Invoice Date',
      sortValue: (r) => r.invoiceDate,
      render: (r) => formatDate(r.invoiceDate),
    },
    {
      id: 'dueDate',
      label: 'Due Date',
      sortValue: (r) => r.dueDate,
      render: (r) => formatDate(r.dueDate),
    },
    {
      id: 'total',
      label: 'Grand Total',
      align: 'right',
      sortValue: (r) => Number(r.breakdown.grandTotal),
      render: (r) => (
        <Typography variant="body2" fontWeight={600}>
          {formatCurrency(r.breakdown.grandTotal, r.currencyCode)}
        </Typography>
      ),
    },
    {
      id: 'outstanding',
      label: 'Outstanding',
      align: 'right',
      sortValue: (r) => r.outstandingAmount,
      render: (r) => formatCurrency(r.outstandingAmount, r.currencyCode),
    },
    {
      id: 'docStatus',
      label: 'Doc Status',
      render: (r) => <StatusBadge status={r.documentStatus} />,
    },
    {
      id: 'payStatus',
      label: 'Payment',
      render: (r) => (r.documentStatus === 'DRAFT' ? '—' : <StatusBadge status={r.paymentStatus} />),
    },
    {
      id: 'creator',
      label: 'Created By',
      render: (r) => r.createdByName,
    },
    {
      id: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <Stack direction="row" spacing={0.5} justifyContent="flex-end" onClick={(e) => e.stopPropagation()}>
          <Tooltip title="Preview / PDF">
            <IconButton size="small" onClick={() => navigate(`/invoices/${r.id}/preview`)} aria-label="Preview invoice">
              <VisibilityOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          {r.documentStatus === 'DRAFT' && hasPermission('invoices:write_draft') && (
            <Tooltip title="Edit Draft">
              <IconButton size="small" onClick={() => navigate(`/invoices/${r.id}/edit`)} aria-label="Edit draft">
                <EditOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {hasPermission('invoices:write_draft') && (
            <Tooltip title="Duplicate">
              <IconButton size="small" onClick={() => handleDuplicate(r)} aria-label="Duplicate invoice">
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title="Activity History">
            <IconButton size="small" onClick={() => setActivityTarget(r)} aria-label="View activity history">
              <TimelineIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      ),
    },
  ];

  return (
    <PageContainer
      title="Invoices"
      subtitle="Manage draft and issued invoices. Issued invoices are immutable and require controlled voiding or Credit/Debit Notes."
      breadcrumbs={[{ label: 'Invoices' }]}
      actions={
        hasPermission('invoices:write_draft') && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/invoices/new')}>
            Create Invoice
          </Button>
        )
      }
    >
      <Tabs
        value={filterTab}
        onChange={(_, v) => setFilterTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 2 }}
      >
        <Tab value="ALL" label={`All (${invoices.length})`} />
        <Tab value="DRAFT" label="Drafts" />
        <Tab value="ISSUED" label="Finalized / Issued" />
        <Tab value="PAID" label="Paid" />
        <Tab value="PARTIAL" label="Partially Paid" />
        <Tab value="UNPAID" label="Unpaid" />
        <Tab value="OVERDUE" label="Overdue" />
      </Tabs>

      <DataTable
        rows={filteredRows}
        columns={columns}
        getRowId={(r) => r.id}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={refetch}
        searchPlaceholder="Search invoice number, customer, template..."
        searchFilter={(r, q) =>
          (r.invoiceNumber || 'draft').toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          r.templateName.toLowerCase().includes(q)
        }
        onRowClick={(r) => navigate(`/invoices/${r.id}/preview`)}
      />

      <Drawer anchor="right" open={Boolean(activityTarget)} onClose={() => setActivityTarget(null)}>
        <Box sx={{ width: { xs: 320, sm: 400 }, p: 3 }}>
          <Typography variant="h6" gutterBottom>
            Invoice Activity History
          </Typography>
          <Typography variant="body2" color="text.secondary" mb={2}>
            {activityTarget?.invoiceNumber || 'Draft'} — {activityTarget?.customerName}
          </Typography>
          <Divider sx={{ mb: 2 }} />
          <Stack spacing={2}>
            {activityTarget?.activities.map((a) => (
              <Box key={a.id} sx={{ p: 1.5, borderRadius: 1.5, border: 1, borderColor: 'divider' }}>
                <Typography variant="subtitle2">{a.action}</Typography>
                <Typography variant="body2">{a.details}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {a.actorName} • {formatDateTime(a.timestamp)}
                </Typography>
              </Box>
            ))}
          </Stack>
        </Box>
      </Drawer>
    </PageContainer>
  );
};
