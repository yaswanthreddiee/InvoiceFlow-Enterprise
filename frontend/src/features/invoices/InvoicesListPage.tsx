import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  Paper,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import TimelineIcon from '@mui/icons-material/Timeline';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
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

type ConfirmModalState =
  | {
      mode: 'DELETE_DRAFTS';
      targets: InvoiceRecord[];
      excludedNonDraftCount: number;
    }
  | {
      mode: 'CANCEL_ISSUED';
      targets: InvoiceRecord[];
      excludedNonIssuedCount: number;
    }
  | null;

export const InvoicesListPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const canDeleteDrafts = hasPermission('invoices:delete_draft');
  const canCancelIssued = hasPermission('invoices:cancel');

  const [filterTab, setFilterTab] = useState<string>('ALL');
  const [activityTarget, setActivityTarget] = useState<InvoiceRecord | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [processingBulk, setProcessingBulk] = useState(false);
  const bulkInFlightRef = useRef(false);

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

  // Keep selectedIds consistent with currently existing/visible invoice rows
  useEffect(() => {
    const visibleIdSet = new Set(filteredRows.map((r) => r.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => visibleIdSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredRows]);

  const selectedInvoices = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return filteredRows.filter((r) => selectedSet.has(r.id));
  }, [filteredRows, selectedIds]);

  const selectedDrafts = useMemo(
    () => selectedInvoices.filter((r) => r.documentStatus === 'DRAFT' && !r.invoiceNumber),
    [selectedInvoices]
  );
  const selectedIssued = useMemo(
    () => selectedInvoices.filter((r) => r.documentStatus === 'ISSUED' || r.documentStatus === 'FINALIZED'),
    [selectedInvoices]
  );
  const selectedCancelledCount = useMemo(
    () => selectedInvoices.filter((r) => r.documentStatus === 'CANCELLED').length,
    [selectedInvoices]
  );

  const handleDuplicate = async (inv: InvoiceRecord) => {
    if (!user) return;
    const copy = await invoiceService.duplicateInvoice(inv.id, user);
    await queryClient.invalidateQueries({ queryKey: ['invoices'] });
    showToast('Duplicated as a new draft invoice', 'success');
    navigate(`/invoices/${copy.id}/edit`);
  };

  const openDeleteDraftsModal = (targets: InvoiceRecord[], excludedNonDraftCount = 0) => {
    setModalError(null);
    setConfirmModal({
      mode: 'DELETE_DRAFTS',
      targets,
      excludedNonDraftCount,
    });
  };

  const openCancelIssuedModal = (targets: InvoiceRecord[], excludedNonIssuedCount = 0) => {
    setModalError(null);
    setCancelReason('');
    setConfirmModal({
      mode: 'CANCEL_ISSUED',
      targets,
      excludedNonIssuedCount,
    });
  };

  const handleConfirmBulkAction = async () => {
    if (!user || !confirmModal || bulkInFlightRef.current) return;
    if (confirmModal.mode === 'CANCEL_ISSUED' && cancelReason.trim().length < 3) {
      setModalError('Please enter a void / cancellation reason (minimum 3 characters).');
      return;
    }

    bulkInFlightRef.current = true;
    setProcessingBulk(true);
    setModalError(null);

    try {
      if (confirmModal.mode === 'DELETE_DRAFTS') {
        const res = await invoiceService.bulkDeleteDrafts(
          confirmModal.targets.map((t) => t.id),
          user
        );
        const deletedSet = new Set(res.deletedIds);
        setSelectedIds((prev) => prev.filter((id) => !deletedSet.has(id)));
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['invoices'] }),
          queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
          queryClient.invalidateQueries({ queryKey: ['reports'] }),
          queryClient.invalidateQueries({ queryKey: ['audit'] }),
        ]);
        showToast(
          `Deleted ${res.deletedCount} draft invoice${res.deletedCount === 1 ? '' : 's'} successfully`,
          'success'
        );
        setConfirmModal(null);
      } else {
        const res = await invoiceService.bulkCancelInvoices(
          confirmModal.targets.map((t) => t.id),
          cancelReason.trim(),
          user
        );
        const cancelledSet = new Set(res.cancelledIds);
        setSelectedIds((prev) => prev.filter((id) => !cancelledSet.has(id)));
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['invoices'] }),
          queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
          queryClient.invalidateQueries({ queryKey: ['reports'] }),
          queryClient.invalidateQueries({ queryKey: ['audit'] }),
        ]);
        showToast(
          `Voided / cancelled ${res.cancelledCount} issued invoice${res.cancelledCount === 1 ? '' : 's'} successfully`,
          'success'
        );
        setConfirmModal(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Operation failed. Please try again.';
      setModalError(msg);
      showToast(msg, 'error');
    } finally {
      bulkInFlightRef.current = false;
      setProcessingBulk(false);
    }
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
          {r.documentStatus === 'DRAFT' && !r.invoiceNumber && canDeleteDrafts && (
            <Tooltip title="Delete Draft">
              <IconButton
                size="small"
                color="error"
                onClick={() => openDeleteDraftsModal([r], 0)}
                aria-label="Delete draft invoice"
              >
                <DeleteOutlineIcon fontSize="small" />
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

      {selectedInvoices.length > 0 && (
        <Paper
          variant="outlined"
          sx={{
            mb: 2,
            px: 2,
            py: 1.5,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
            bgcolor: 'action.selected',
            borderColor: 'primary.light',
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="subtitle2" fontWeight={700}>
              Selected: {selectedInvoices.length} invoice{selectedInvoices.length === 1 ? '' : 's'}
            </Typography>
            {selectedDrafts.length > 0 && (
              <Chip size="small" label={`${selectedDrafts.length} Draft`} variant="outlined" />
            )}
            {selectedIssued.length > 0 && (
              <Chip size="small" label={`${selectedIssued.length} Issued`} color="primary" variant="outlined" />
            )}
            {selectedCancelledCount > 0 && (
              <Chip size="small" label={`${selectedCancelledCount} Cancelled`} variant="outlined" />
            )}
            {selectedDrafts.length === 0 && selectedIssued.length > 0 && !canCancelIssued && (
              <Typography variant="caption" color="text.secondary">
                Issued invoices cannot be permanently deleted.
              </Typography>
            )}
            {selectedDrafts.length > 0 && !canDeleteDrafts && (
              <Typography variant="caption" color="text.secondary">
                Only authorized administrators can permanently delete draft invoices.
              </Typography>
            )}
          </Stack>

          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {canDeleteDrafts && selectedDrafts.length > 0 && (
              <Button
                size="small"
                color="error"
                variant="contained"
                startIcon={<DeleteOutlineIcon />}
                disabled={processingBulk}
                onClick={() =>
                  openDeleteDraftsModal(
                    selectedDrafts,
                    selectedInvoices.length - selectedDrafts.length
                  )
                }
              >
                Delete Selected ({selectedDrafts.length} Draft{selectedDrafts.length === 1 ? '' : 's'})
              </Button>
            )}
            {canCancelIssued && selectedIssued.length > 0 && (
              <Button
                size="small"
                color="warning"
                variant="outlined"
                startIcon={<BlockOutlinedIcon />}
                disabled={processingBulk}
                onClick={() =>
                  openCancelIssuedModal(
                    selectedIssued,
                    selectedInvoices.length - selectedIssued.length
                  )
                }
              >
                Void / Cancel Selected ({selectedIssued.length} Issued)
              </Button>
            )}
            <Button
              size="small"
              variant="text"
              disabled={processingBulk}
              onClick={() => setSelectedIds([])}
            >
              Clear Selection
            </Button>
          </Stack>
        </Paper>
      )}

      <DataTable
        rows={filteredRows}
        columns={columns}
        getRowId={(r) => r.id}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={refetch}
        selectable
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        itemLabelPlural="invoices"
        searchPlaceholder="Search invoice number, customer, template..."
        searchFilter={(r, q) =>
          (r.invoiceNumber || 'draft').toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          r.templateName.toLowerCase().includes(q)
        }
        onRowClick={(r) => navigate(`/invoices/${r.id}/preview`)}
      />

      <Dialog
        open={Boolean(confirmModal)}
        onClose={() => {
          if (!processingBulk) setConfirmModal(null);
        }}
        maxWidth="md"
        fullWidth
      >
        {confirmModal && (
          <>
            <DialogTitle>
              {confirmModal.mode === 'DELETE_DRAFTS'
                ? 'Confirm Invoice Deletion'
                : confirmModal.targets.length === 1
                ? 'Void / Cancel Invoice'
                : `Void / Cancel ${confirmModal.targets.length} Invoices`}
            </DialogTitle>
            <DialogContent dividers>
              {modalError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {modalError}
                </Alert>
              )}

              <Typography variant="body1" mb={1.5}>
                {confirmModal.mode === 'DELETE_DRAFTS'
                  ? `Are you sure you want to delete the selected ${confirmModal.targets.length} draft invoice${
                      confirmModal.targets.length === 1 ? '' : 's'
                    }? This action cannot be undone.`
                  : `Are you sure you want to void / cancel the selected ${confirmModal.targets.length} issued invoice${
                      confirmModal.targets.length === 1 ? '' : 's'
                    }? Issued invoices are immutable and remain preserved as Cancelled in audit history.`}
              </Typography>

              {confirmModal.mode === 'DELETE_DRAFTS' && confirmModal.excludedNonDraftCount > 0 && (
                <Alert severity="info" sx={{ mb: 2 }}>
                  {confirmModal.excludedNonDraftCount} selected non-draft invoice
                  {confirmModal.excludedNonDraftCount === 1 ? '' : 's'} (Issued or Cancelled) will not be permanently deleted.
                </Alert>
              )}

              {confirmModal.mode === 'CANCEL_ISSUED' && confirmModal.excludedNonIssuedCount > 0 && (
                <Alert severity="info" sx={{ mb: 2 }}>
                  {confirmModal.excludedNonIssuedCount} selected non-issued invoice
                  {confirmModal.excludedNonIssuedCount === 1 ? '' : 's'} will not be voided in this action.
                </Alert>
              )}

              <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                Selected Invoices ({confirmModal.targets.length}):
              </Typography>

              <Paper variant="outlined" sx={{ maxHeight: 260, overflow: 'auto', mb: confirmModal.mode === 'CANCEL_ISSUED' ? 2 : 0 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Invoice #</TableCell>
                      <TableCell>Customer</TableCell>
                      <TableCell align="right">Amount</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {confirmModal.targets.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell sx={{ fontWeight: 600 }}>{inv.invoiceNumber || 'DRAFT'}</TableCell>
                        <TableCell>{inv.customerName}</TableCell>
                        <TableCell align="right">
                          {formatCurrency(inv.breakdown.grandTotal, inv.currencyCode)}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={inv.documentStatus} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Paper>

              {confirmModal.mode === 'CANCEL_ISSUED' && (
                <TextField
                  fullWidth
                  required
                  multiline
                  minRows={2}
                  label="Void / Cancellation Reason"
                  placeholder="Enter reason for voiding (minimum 3 characters)"
                  value={cancelReason}
                  disabled={processingBulk}
                  onChange={(e) => {
                    setCancelReason(e.target.value);
                    if (modalError) setModalError(null);
                  }}
                />
              )}
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setConfirmModal(null)} disabled={processingBulk}>
                Cancel
              </Button>
              <Button
                variant="contained"
                color={confirmModal.mode === 'DELETE_DRAFTS' ? 'error' : 'warning'}
                disabled={processingBulk}
                startIcon={processingBulk ? <CircularProgress size={16} color="inherit" /> : undefined}
                onClick={handleConfirmBulkAction}
              >
                {processingBulk
                  ? confirmModal.mode === 'DELETE_DRAFTS'
                    ? 'Deleting...'
                    : 'Voiding...'
                  : confirmModal.mode === 'DELETE_DRAFTS'
                  ? 'Confirm Delete'
                  : 'Void / Cancel Invoice'}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>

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
