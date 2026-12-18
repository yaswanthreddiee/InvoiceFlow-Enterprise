import React, { useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import PrintIcon from '@mui/icons-material/Print';
import DownloadIcon from '@mui/icons-material/Download';
import ShareIcon from '@mui/icons-material/Share';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { env } from '@/config/env';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { ApiError, downloadBackendFile } from '@/services/apiClient';
import { companyService } from '@/services/companyService';
import { invoiceService } from '@/services/invoiceService';
import { paymentService } from '@/services/paymentService';
import { templateService } from '@/services/templateService';
import { ConfirmDialog } from '@/shared/components/ConfirmDialog';
import { ErrorState } from '@/shared/components/ErrorState';
import { InvoiceDocumentPreview } from '@/shared/components/InvoiceDocumentPreview';
import { LoadingSkeleton } from '@/shared/components/LoadingSkeleton';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { Customer, PaymentMethod } from '@/types';
import { formatCurrency, formatDate } from '@/utils/formatters';

export const InvoicePreviewPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [zoom, setZoom] = useState(0.95);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [shareEmailError, setShareEmailError] = useState<string | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const finalizingRef = useRef(false);

  const canViewPayments = hasPermission('payments:read') || hasPermission('payments:history');
  const canRecordPay = hasPermission('payments:write');
  const canPartialPay = hasPermission('payments:partial') || user?.roleCode === 'COMPANY_ADMIN';
  const canMarkPaid = hasPermission('payments:mark_paid') || user?.roleCode === 'COMPANY_ADMIN';

  const { data: invoice, isLoading, error } = useQuery({
    queryKey: ['invoice', id],
    queryFn: () => invoiceService.getInvoiceById(id!, user!),
    enabled: Boolean(id && user),
  });

  const { data: invoicePayments = [] } = useQuery({
    queryKey: ['invoice-payments', id],
    queryFn: () => paymentService.listByInvoice(id!),
    enabled: Boolean(id && user && canViewPayments),
  });

  const { data: template } = useQuery({
    queryKey: ['template', invoice?.templateId],
    queryFn: () => templateService.getTemplateById(invoice!.templateId),
    enabled: Boolean(invoice?.templateId),
    staleTime: 5 * 60_000,
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: companyService.getCompanyProfile,
    staleTime: 5 * 60_000,
  });

  if (isLoading) {
    return (
      <PageContainer title="Invoice Preview">
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }
  if (error || !invoice || !template || !company) {
    return (
      <PageContainer title="Invoice Preview">
        <ErrorState message={error instanceof Error ? error.message : 'Unable to load invoice'} />
      </PageContainer>
    );
  }

  const customer: Customer | null = {
    id: invoice.customerId || 'custom-customer',
    customerCode: invoice.customerId ? 'CUSTOMER' : 'CUSTOM',
    customerType: invoice.customerGstin ? 'B2B' : 'B2C',
    name: invoice.customerName,
    email: invoice.customerEmail || '',
    mobileNumber: invoice.customerPhone || '',
    gstin: invoice.customerGstin,
    billingAddress: invoice.customCustomer?.billingAddress || invoice.customerAddress || '',
    stateCode: invoice.customerStateCode || invoice.placeOfSupplyCode,
    stateName: invoice.customCustomer?.stateName || invoice.customerStateName || '',
    pinCode: invoice.customCustomer?.pinCode || invoice.customerPinCode || '',
    isArchived: false,
    totalInvoiced: 0,
    outstandingBalance: invoice.outstandingAmount,
    createdAt: invoice.createdAt,
  };

  const openPaymentModal = () => {
    setPayAmount(
      canMarkPaid ? invoice.outstandingAmount : Math.round((invoice.outstandingAmount / 2) * 100) / 100
    );
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayMethod('UPI');
    setPayRef('');
    setPayNotes('');
    setPaymentModalOpen(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const isFullSettlement = payAmount >= invoice.outstandingAmount - 0.001;
    if (!isFullSettlement && !canPartialPay) {
      showToast('You do not have permission to record partial payments.', 'error');
      return;
    }
    if (isFullSettlement && !canMarkPaid) {
      showToast('You do not have permission to mark invoices as fully Paid.', 'error');
      return;
    }
    try {
      setRecordingPay(true);
      const rec = await paymentService.recordPayment(
        {
          invoiceId: invoice.id,
          paymentDate: payDate,
          amount: payAmount,
          paymentMethod: payMethod,
          transactionReference: payRef.trim(),
          notes: payNotes.trim() || undefined,
        },
        user
      );
      await queryClient.invalidateQueries({ queryKey: ['invoice', id] });
      await queryClient.invalidateQueries({ queryKey: ['invoice-payments', id] });
      await queryClient.invalidateQueries({ queryKey: ['invoices'] });
      await queryClient.invalidateQueries({ queryKey: ['payments'] });
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
      setPaymentModalOpen(false);
      showToast(`Recorded ${rec.paymentNumber} (₹${payAmount.toFixed(2)})`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to record payment', 'error');
    } finally {
      setRecordingPay(false);
    }
  };

  const handleFinalize = async () => {
    if (finalizingRef.current) return;
    if (template.code === 'TOUR_OPERATOR_GST_V1') {
      navigate(`/invoices/${invoice.id}/edit`);
      return;
    }
    finalizingRef.current = true;
    setFinalizing(true);
    try {
      const issued = await invoiceService.finalizeInvoice(invoice.id, user!);
      queryClient.setQueryData(['invoice', issued.id], issued);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      showToast(`Invoice Issued Successfully (${issued.invoiceNumber})`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to finalize', 'error');
    } finally {
      finalizingRef.current = false;
      setFinalizing(false);
    }
  };

  const handleCancel = async (reason: string) => {
    try {
      await invoiceService.cancelInvoice(invoice.id, reason, user!);
      await queryClient.invalidateQueries({ queryKey: ['invoice', id] });
      await queryClient.invalidateQueries({ queryKey: ['invoices'] });
      setCancelOpen(false);
      showToast('Invoice cancelled', 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Cancel failed', 'error');
    }
  };

  const handlePrintInvoice = () => {
    const prevTitle = document.title;
    document.title = invoice.invoiceNumber || 'TAX INVOICE';
    const restoreTitle = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle);
    window.print();
    window.setTimeout(restoreTitle, 1000);
  };

  const handleDownloadPdf = async () => {
    if (env.useMockApi) {
      showToast('Using browser Print-to-PDF preview in Mock Mode', 'info');
      handlePrintInvoice();
      return;
    }
    try {
      setDownloadingPdf(true);
      const downloadPath = await invoiceService.getPdfDownloadPath(invoice.id);
      if (downloadPath) {
        const safeName = `${(invoice.invoiceNumber || `draft-${invoice.id}`).replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`;
        const fileName = await downloadBackendFile(downloadPath, safeName);
        showToast(`Downloaded ${fileName}`, 'success');
      } else {
        handlePrintInvoice();
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to generate PDF', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSendShareEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = shareEmail.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmed || !emailPattern.test(trimmed)) {
      setShareEmailError('Enter a valid recipient email address');
      return;
    }
    try {
      setShareEmailError(null);
      setSendingEmail(true);
      await invoiceService.shareInvoiceEmail(invoice.id, trimmed);
      setShareOpen(false);
      showToast(`Invoice emailed to ${trimmed}`, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Unable to send invoice email',
        'error'
      );
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <PageContainer
      title={invoice.invoiceNumber ? `Invoice ${invoice.invoiceNumber}` : 'Draft Invoice Preview'}
      subtitle={`${invoice.customerName} • ${invoice.templateName} v${invoice.templateVersionNumber}`}
      breadcrumbs={[{ label: 'Invoices', to: '/invoices' }, { label: invoice.invoiceNumber || 'Preview' }]}
      actions={
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ '@media print': { display: 'none' } }}>
          <StatusBadge status={invoice.documentStatus} size="medium" />
          <StatusBadge status={invoice.paymentStatus} size="medium" />
          <Button size="small" startIcon={<ArrowBackIcon />} onClick={() => navigate('/invoices')}>
            All Invoices
          </Button>
        </Stack>
      }
    >
      {/* Toolbar */}
      <Card sx={{ mb: 2.5, '@media print': { display: 'none' } }}>
        <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1.5} alignItems={{ md: 'center' }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Button size="small" startIcon={<ZoomOutIcon />} onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2)))}>
                Zoom Out
              </Button>
              <Typography variant="body2" fontWeight={600}>{Math.round(zoom * 100)}%</Typography>
              <Button size="small" startIcon={<ZoomInIcon />} onClick={() => setZoom((z) => Math.min(1.3, +(z + 0.1).toFixed(2)))}>
                Zoom In
              </Button>
            </Stack>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {invoice.documentStatus === 'DRAFT' && hasPermission('invoices:write_draft') && (
                <Button size="small" variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => navigate(`/invoices/${invoice.id}/edit`)}>
                  Edit Draft
                </Button>
              )}
              {invoice.documentStatus === 'DRAFT' && hasPermission('invoices:finalize') && (
                <Button
                  size="small"
                  variant="contained"
                  startIcon={<CheckCircleOutlineIcon />}
                  disabled={finalizing}
                  onClick={handleFinalize}
                >
                  {finalizing ? 'Finalizing Invoice...' : template.code === 'TOUR_OPERATOR_GST_V1' ? 'Complete & Finalize' : 'Finalize & Issue'}
                </Button>
              )}
              {invoice.documentStatus === 'ISSUED' &&
                invoice.outstandingAmount > 0 &&
                canRecordPay &&
                (canPartialPay || canMarkPaid) && (
                  <Button
                    size="small"
                    variant="contained"
                    color="success"
                    startIcon={<PaymentsOutlinedIcon />}
                    onClick={openPaymentModal}
                  >
                    Record Payment
                  </Button>
                )}
              {hasPermission('invoices:pdf') && (
                <>
                  <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={handlePrintInvoice}>
                    Print
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<DownloadIcon />}
                    disabled={downloadingPdf}
                    onClick={handleDownloadPdf}
                  >
                    {downloadingPdf ? 'Preparing PDF...' : 'Download / Generate PDF'}
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<ShareIcon />}
                    onClick={() => {
                      setShareEmail(invoice.customerEmail || customer?.email || '');
                      setShareEmailError(null);
                      setShareOpen(true);
                    }}
                  >
                    Share
                  </Button>
                </>
              )}
              {invoice.documentStatus === 'ISSUED' && hasPermission('invoices:cancel') && (
                <Button size="small" color="error" startIcon={<CancelOutlinedIcon />} onClick={() => setCancelOpen(true)}>
                  Void / Cancel
                </Button>
              )}
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {invoice.documentStatus === 'CANCELLED' && (
        <Alert severity="error" sx={{ mb: 2, '@media print': { display: 'none' } }}>
          This invoice was voided/cancelled. Reason: {invoice.cancelReason}
        </Alert>
      )}

      <Box
        id="invoice-print-area"
        sx={{
          bgcolor: (t) => (t.palette.mode === 'light' ? '#E2E8F0' : '#0F172A'),
          p: { xs: 1, sm: 3 },
          borderRadius: 2,
          '@media print': { bgcolor: '#fff', p: 0 },
        }}
      >
        <InvoiceDocumentPreview
          template={template}
          company={company}
          customer={customer}
          invoiceNumber={invoice.invoiceNumber}
          invoiceDate={invoice.invoiceDate}
          dueDate={invoice.dueDate}
          placeOfSupplyCode={invoice.placeOfSupplyCode}
          currencyCode={invoice.currencyCode}
          isReverseCharge={invoice.isReverseCharge}
          dynamicFieldValues={invoice.dynamicFieldValues}
          items={invoice.items}
          breakdown={invoice.breakdown}
          paymentStatus={invoice.paymentStatus}
          paidAmount={invoice.paidAmount}
          outstandingAmount={invoice.outstandingAmount}
          latestPaymentMethod={invoice.latestPaymentMethod}
          customerAddress={invoice.customerAddress}
          customerPhone={invoice.customerPhone}
          customerEmail={invoice.customerEmail}
          notes={invoice.notes}
          termsAndConditions={invoice.termsAndConditions}
          zoom={zoom}
        />
      </Box>

      {canViewPayments && invoice.documentStatus === 'ISSUED' && (
        <Card sx={{ mt: 2.5, '@media print': { display: 'none' } }}>
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5}>
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  Payment History & Settlement Balance
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Paid: {formatCurrency(invoice.paidAmount, invoice.currencyCode)} • Outstanding:{' '}
                  {formatCurrency(invoice.outstandingAmount, invoice.currencyCode)}
                </Typography>
              </Box>
              {invoice.outstandingAmount > 0 && canRecordPay && (canPartialPay || canMarkPaid) && (
                <Button size="small" variant="outlined" startIcon={<PaymentsOutlinedIcon />} onClick={openPaymentModal}>
                  Record Payment
                </Button>
              )}
            </Stack>
            {invoicePayments.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No payments recorded yet for this invoice.
              </Typography>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Receipt #</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Method</TableCell>
                    <TableCell>Reference</TableCell>
                    <TableCell>Recorded By</TableCell>
                    <TableCell align="right">Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {invoicePayments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell sx={{ fontWeight: 700 }}>{p.paymentNumber}</TableCell>
                      <TableCell>{formatDate(p.paymentDate)}</TableCell>
                      <TableCell>{p.paymentMethod.replace('_', ' ')}</TableCell>
                      <TableCell>{p.transactionReference || '—'}</TableCell>
                      <TableCell>{p.recordedByName}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {formatCurrency(p.amount, invoice.currencyCode)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={paymentModalOpen} onClose={() => setPaymentModalOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Record Payment</DialogTitle>
        <DialogContent>
          <Stack component="form" id="invoice-record-payment-form" onSubmit={handleRecordPayment} spacing={2} pt={1}>
            <Alert severity="info">
              Outstanding Balance: <strong>{formatCurrency(invoice.outstandingAmount, invoice.currencyCode)}</strong>
            </Alert>
            <TextField
              label={`Amount Received (${invoice.currencyCode})`}
              type="number"
              size="small"
              required
              fullWidth
              inputProps={{ min: 0.01, max: invoice.outstandingAmount, step: 'any' }}
              value={payAmount}
              onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
              helperText={
                payAmount >= invoice.outstandingAmount - 0.001
                  ? 'Full settlement — invoice will be marked Paid'
                  : 'Partial payment — remaining balance stays open'
              }
            />
            <TextField
              select
              label="Payment Mode"
              size="small"
              fullWidth
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
            >
              <MenuItem value="UPI">UPI</MenuItem>
              <MenuItem value="BANK_TRANSFER">Bank Transfer</MenuItem>
              <MenuItem value="CARD">Card</MenuItem>
              <MenuItem value="CASH">Cash</MenuItem>
              <MenuItem value="CHEQUE">Cheque</MenuItem>
              <MenuItem value="OTHER">Other</MenuItem>
            </TextField>
            <TextField
              label="Payment Date"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              fullWidth
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
            />
            <TextField
              label="Transaction Reference / UTR"
              size="small"
              fullWidth
              placeholder="UTR / UPI Ref / Cheque No."
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
            />
            <TextField
              label="Notes (Optional)"
              size="small"
              fullWidth
              multiline
              rows={2}
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPaymentModalOpen(false)}>Cancel</Button>
          <Button
            type="submit"
            form="invoice-record-payment-form"
            variant="contained"
            color="success"
            disabled={recordingPay || payAmount <= 0}
          >
            {recordingPay ? 'Saving...' : 'Save Payment'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={cancelOpen}
        title="Void / Cancel Issued Invoice"
        description={`Voiding ${invoice.invoiceNumber} marks it cancelled permanently and preserves the audit trail.`}
        confirmLabel="Confirm Cancellation"
        confirmColor="error"
        requireReason
        reasonLabel="Mandatory Cancellation Reason"
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancel}
      />

      <Dialog open={shareOpen} onClose={() => setShareOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Share Invoice</DialogTitle>
        <DialogContent>
          <Stack component="form" id="share-email-form" onSubmit={handleSendShareEmail} spacing={2} pt={1} noValidate>
            <TextField
              label="Recipient Email"
              type="email"
              size="small"
              fullWidth
              required
              value={shareEmail}
              error={Boolean(shareEmailError)}
              helperText={shareEmailError || 'The generated invoice PDF will be attached to this email.'}
              onChange={(e) => {
                setShareEmail(e.target.value);
                if (shareEmailError) setShareEmailError(null);
              }}
            />
            <Button
              type="submit"
              variant="contained"
              disabled={sendingEmail || !shareEmail.trim()}
            >
              {sendingEmail ? 'Sending...' : 'Send via Email'}
            </Button>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShareOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </PageContainer>
  );
};
