import React, { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid2 as Grid,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import ReceiptOutlinedIcon from '@mui/icons-material/ReceiptOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { env } from '@/config/env';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { ApiError, downloadBackendFile } from '@/services/apiClient';
import { invoiceService } from '@/services/invoiceService';
import { paymentService } from '@/services/paymentService';
import { DataTable, type DataTableColumn } from '@/shared/components/DataTable';
import { StatCard } from '@/shared/components/StatCard';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { InvoiceRecord, PaymentMethod, PaymentRecord } from '@/types';
import { formatCurrency, formatDate } from '@/utils/formatters';

export const PaymentsPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState<PaymentRecord | null>(null);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amount, setAmount] = useState(0);
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [transactionReference, setTransactionReference] = useState('');
  const [notes, setNotes] = useState('');

  const { data: payments = [], isLoading: loadingPayments } = useQuery({
    queryKey: ['payments'],
    queryFn: paymentService.listPayments,
  });

  const { data: invoices = [], isLoading: loadingInvoices } = useQuery({
    queryKey: ['invoices', user?.id],
    queryFn: () => invoiceService.listInvoices(user!),
    enabled: Boolean(user),
  });

  const outstandingInvoices = invoices.filter(
    (i) => i.documentStatus === 'ISSUED' && i.outstandingAmount > 0
  );

  const totalCollected = payments.reduce((s, p) => s + p.amount, 0);
  const totalOutstanding = outstandingInvoices.reduce((s, i) => s + i.outstandingAmount, 0);
  const overdueCount = outstandingInvoices.filter((i) => i.paymentStatus === 'OVERDUE').length;

  const openRecordModal = (inv?: InvoiceRecord) => {
    const target = inv ?? outstandingInvoices[0];
    setSelectedInvoiceId(target?.id || '');
    setAmount(target?.outstandingAmount || 0);
    setTransactionReference('');
    setNotes('');
    setModalOpen(true);
  };

  const canPartialPay = hasPermission('payments:partial') || user?.roleCode === 'COMPANY_ADMIN';
  const canMarkPaid = hasPermission('payments:mark_paid') || user?.roleCode === 'COMPANY_ADMIN';

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const inv = outstandingInvoices.find((i) => i.id === selectedInvoiceId);
    if (inv) {
      const isFullSettlement = amount >= inv.outstandingAmount - 0.001;
      if (!isFullSettlement && !canPartialPay) {
        showToast('Missing permission: payments:partial', 'error');
        return;
      }
      if (isFullSettlement && !canMarkPaid) {
        showToast('Missing permission: payments:mark_paid', 'error');
        return;
      }
    }
    try {
      const rec = await paymentService.recordPayment(
        { invoiceId: selectedInvoiceId, paymentDate, amount, paymentMethod, transactionReference, notes },
        user
      );
      await queryClient.invalidateQueries({ queryKey: ['payments'] });
      await queryClient.invalidateQueries({ queryKey: ['invoices'] });
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
      setModalOpen(false);
      showToast(`Recorded ${rec.paymentNumber}`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to record payment', 'error');
    }
  };

  const paymentColumns: DataTableColumn<PaymentRecord>[] = [
    { id: 'num', label: 'Receipt #', render: (r) => <Typography fontWeight={700}>{r.paymentNumber}</Typography> },
    { id: 'inv', label: 'Invoice #', render: (r) => r.invoiceNumber },
    { id: 'cust', label: 'Customer', render: (r) => r.customerName },
    { id: 'date', label: 'Date', sortValue: (r) => r.paymentDate, render: (r) => formatDate(r.paymentDate) },
    { id: 'method', label: 'Method', render: (r) => r.paymentMethod.replace('_', ' ') },
    { id: 'ref', label: 'Reference', render: (r) => r.transactionReference || '—' },
    { id: 'amt', label: 'Amount', align: 'right', sortValue: (r) => r.amount, render: (r) => formatCurrency(r.amount) },
    {
      id: 'actions',
      label: 'Receipt',
      align: 'right',
      render: (r) => (
        <Button size="small" startIcon={<ReceiptOutlinedIcon />} onClick={() => setReceiptTarget(r)}>
          Receipt
        </Button>
      ),
    },
  ];

  const outstandingColumns: DataTableColumn<InvoiceRecord>[] = [
    { id: 'inv', label: 'Invoice #', render: (r) => <Typography fontWeight={700}>{r.invoiceNumber}</Typography> },
    { id: 'cust', label: 'Customer', render: (r) => r.customerName },
    { id: 'due', label: 'Due Date', render: (r) => formatDate(r.dueDate) },
    { id: 'total', label: 'Grand Total', align: 'right', render: (r) => formatCurrency(r.breakdown.grandTotal) },
    { id: 'paid', label: 'Paid', align: 'right', render: (r) => formatCurrency(r.paidAmount) },
    { id: 'out', label: 'Outstanding', align: 'right', render: (r) => <Typography fontWeight={700} color="error.main">{formatCurrency(r.outstandingAmount)}</Typography> },
    { id: 'status', label: 'Status', render: (r) => <StatusBadge status={r.paymentStatus} /> },
    {
      id: 'actions',
      label: 'Action',
      align: 'right',
      render: (r) =>
        hasPermission('payments:write') ? (
          <Button size="small" variant="contained" onClick={() => openRecordModal(r)}>
            Record Payment
          </Button>
        ) : null,
    },
  ];

  return (
    <PageContainer
      title="Payments & Receivables"
      subtitle="Record partial or full payments, track outstanding balances, and issue payment receipts."
      breadcrumbs={[{ label: 'Payments' }]}
      actions={
        hasPermission('payments:write') && (
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            disabled={outstandingInvoices.length === 0}
            onClick={() => openRecordModal()}
          >
            Record Payment
          </Button>
        )
      }
    >
      <Grid container spacing={2.5} mb={3}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard title="Total Collected" value={formatCurrency(totalCollected)} icon={<CheckCircleOutlineIcon />} accent="success.main" />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard title="Total Outstanding" value={formatCurrency(totalOutstanding)} icon={<PaymentsOutlinedIcon />} accent="warning.main" />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard title="Overdue Invoices" value={overdueCount} icon={<WarningAmberIcon />} accent="error.main" />
        </Grid>
      </Grid>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label={`Outstanding Invoices (${outstandingInvoices.length})`} />
        <Tab label={`Payment History (${payments.length})`} />
      </Tabs>

      {tab === 0 ? (
        <DataTable
          rows={outstandingInvoices}
          columns={outstandingColumns}
          getRowId={(r) => r.id}
          loading={loadingInvoices}
          searchPlaceholder="Search invoice # or customer..."
          searchFilter={(r, q) =>
            (r.invoiceNumber || '').toLowerCase().includes(q) || r.customerName.toLowerCase().includes(q)
          }
        />
      ) : (
        <DataTable
          rows={payments}
          columns={paymentColumns}
          getRowId={(r) => r.id}
          loading={loadingPayments}
          searchPlaceholder="Search receipt #, invoice #, reference..."
          searchFilter={(r, q) =>
            r.paymentNumber.toLowerCase().includes(q) ||
            r.invoiceNumber.toLowerCase().includes(q) ||
            r.customerName.toLowerCase().includes(q) ||
            r.transactionReference.toLowerCase().includes(q)
          }
        />
      )}

      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Record Invoice Payment</DialogTitle>
        <DialogContent>
          <Box component="form" id="payment-form" onSubmit={handleRecordPayment}>
          <Stack spacing={2} pt={1}>
            <TextField
              select
              required
              size="small"
              label="Invoice"
              value={selectedInvoiceId}
              onChange={(e) => {
                const inv = outstandingInvoices.find((i) => i.id === e.target.value);
                setSelectedInvoiceId(e.target.value);
                if (inv) setAmount(inv.outstandingAmount);
              }}
            >
              {outstandingInvoices.map((i) => (
                <MenuItem key={i.id} value={i.id}>
                  {i.invoiceNumber} — {i.customerName} (Due: {formatCurrency(i.outstandingAmount)})
                </MenuItem>
              ))}
            </TextField>
            <Stack direction="row" spacing={2}>
              <TextField
                required
                fullWidth
                size="small"
                type="number"
                label="Amount Received (₹)"
                inputProps={{ min: 0.01, step: 'any' }}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value) || 0)}
              />
              <TextField
                required
                fullWidth
                size="small"
                type="date"
                label="Payment Date"
                InputLabelProps={{ shrink: true }}
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                select
                fullWidth
                size="small"
                label="Payment Method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              >
                <MenuItem value="UPI">UPI</MenuItem>
                <MenuItem value="BANK_TRANSFER">Bank Transfer (NEFT/RTGS/IMPS)</MenuItem>
                <MenuItem value="CASH">Cash</MenuItem>
                <MenuItem value="CARD">Card</MenuItem>
                <MenuItem value="CHEQUE">Cheque</MenuItem>
                <MenuItem value="OTHER">Other</MenuItem>
              </TextField>
              <TextField
                fullWidth
                size="small"
                label="Transaction / UTR Reference"
                value={transactionReference}
                onChange={(e) => setTransactionReference(e.target.value)}
              />
            </Stack>
            <TextField
              size="small"
              multiline
              rows={2}
              label="Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Stack>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setModalOpen(false)}>Cancel</Button>
          <Button type="submit" form="payment-form" variant="contained">Save Payment</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(receiptTarget)} onClose={() => setReceiptTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Payment Receipt</DialogTitle>
        <DialogContent>
          {receiptTarget && (
            <Paper variant="outlined" sx={{ p: 2.5 }}>
              <Typography variant="subtitle1" fontWeight={700} color="primary">
                {receiptTarget.paymentNumber}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
                Date: {formatDate(receiptTarget.paymentDate)}
              </Typography>
              <Divider sx={{ mb: 1.5 }} />
              <Stack spacing={0.75}>
                <Typography variant="body2"><strong>Customer:</strong> {receiptTarget.customerName}</Typography>
                <Typography variant="body2"><strong>Against Invoice:</strong> {receiptTarget.invoiceNumber}</Typography>
                <Typography variant="body2"><strong>Method:</strong> {receiptTarget.paymentMethod}</Typography>
                <Typography variant="body2"><strong>Reference:</strong> {receiptTarget.transactionReference || 'N/A'}</Typography>
                <Typography variant="h6" color="success.main" pt={1}>
                  Paid: {formatCurrency(receiptTarget.amount)}
                </Typography>
              </Stack>
            </Paper>
          )}
        </DialogContent>
        <DialogActions>
          {!env.useMockApi && receiptTarget && (
            <Button
              variant="contained"
              onClick={async () => {
                try {
                  const path = await paymentService.getReceiptDownloadPath(receiptTarget.id);
                  if (path) {
                    const safeReceipt = `${receiptTarget.paymentNumber.replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`;
                    const fileName = await downloadBackendFile(path, safeReceipt);
                    showToast(`Downloaded ${fileName}`, 'success');
                  }
                } catch (err) {
                  showToast(err instanceof ApiError ? err.message : 'Receipt PDF error', 'error');
                }
              }}
            >
              Download PDF Receipt
            </Button>
          )}
          <Button onClick={() => window.print()}>Print Receipt</Button>
          <Button onClick={() => setReceiptTarget(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </PageContainer>
  );
};
