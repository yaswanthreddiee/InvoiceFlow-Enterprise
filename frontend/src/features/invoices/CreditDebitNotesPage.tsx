import React, { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GST_RATES } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { ApiError } from '@/services/apiClient';
import { invoiceService } from '@/services/invoiceService';
import { DataTable, type DataTableColumn } from '@/shared/components/DataTable';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { CreditDebitNote } from '@/types';
import { formatCurrency, formatDate } from '@/utils/formatters';

export const CreditDebitNotesPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [noteType, setNoteType] = useState<'CREDIT_NOTE' | 'DEBIT_NOTE'>('CREDIT_NOTE');
  const [invoiceId, setInvoiceId] = useState('');
  const [reason, setReason] = useState('');
  const [subtotal, setSubtotal] = useState(0);
  const [taxRate, setTaxRate] = useState(18);

  const { data: notes = [], isLoading } = useQuery({
    queryKey: ['credit-debit-notes'],
    queryFn: invoiceService.listNotes,
  });

  const { data: invoices = [] } = useQuery({
    queryKey: ['invoices', user?.id],
    queryFn: () => invoiceService.listInvoices(user!),
    enabled: Boolean(user),
  });

  const issuedInvoices = invoices.filter((i) => i.documentStatus === 'ISSUED');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      const created = await invoiceService.createNote(
        { noteType, originalInvoiceId: invoiceId, reason, subtotalAmount: subtotal, taxRate },
        user
      );
      await queryClient.invalidateQueries({ queryKey: ['credit-debit-notes'] });
      setOpen(false);
      setReason('');
      setSubtotal(0);
      showToast(`Issued ${created.noteNumber}`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to issue note', 'error');
    }
  };

  const columns: DataTableColumn<CreditDebitNote>[] = [
    { id: 'num', label: 'Note #', render: (r) => <Typography fontWeight={700}>{r.noteNumber}</Typography> },
    { id: 'type', label: 'Type', render: (r) => r.noteType.replace('_', ' ') },
    { id: 'orig', label: 'Original Invoice', render: (r) => r.originalInvoiceNumber },
    { id: 'cust', label: 'Customer', render: (r) => r.customerName },
    { id: 'date', label: 'Date', render: (r) => formatDate(r.noteDate) },
    { id: 'total', label: 'Total (Incl. Tax)', align: 'right', render: (r) => formatCurrency(r.totalAmount) },
    { id: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <PageContainer
      title="Credit & Debit Notes"
      subtitle="Controlled financial adjustments linked to issued invoices without altering historical invoice records."
      breadcrumbs={[{ label: 'Invoices', to: '/invoices' }, { label: 'Credit & Debit Notes' }]}
      actions={
        hasPermission('notes:write') && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpen(true)}>
            Issue Credit / Debit Note
          </Button>
        )
      }
    >
      <DataTable
        rows={notes}
        columns={columns}
        getRowId={(r) => r.id}
        loading={isLoading}
        searchPlaceholder="Search note #, invoice #, customer..."
        searchFilter={(r, q) =>
          r.noteNumber.toLowerCase().includes(q) ||
          r.originalInvoiceNumber.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q)
        }
      />

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Issue Credit / Debit Note</DialogTitle>
        <DialogContent>
          <Box component="form" id="note-form" onSubmit={handleSubmit}>
          <Stack spacing={2} pt={1}>
            <TextField
              select
              label="Note Type"
              size="small"
              value={noteType}
              onChange={(e) => setNoteType(e.target.value as 'CREDIT_NOTE' | 'DEBIT_NOTE')}
            >
              <MenuItem value="CREDIT_NOTE">Credit Note (Reduce Receivable)</MenuItem>
              <MenuItem value="DEBIT_NOTE">Debit Note (Additional Charge)</MenuItem>
            </TextField>
            <TextField
              select
              required
              label="Original Issued Invoice"
              size="small"
              value={invoiceId}
              onChange={(e) => setInvoiceId(e.target.value)}
            >
              {issuedInvoices.map((inv) => (
                <MenuItem key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} — {inv.customerName} ({formatCurrency(inv.breakdown.grandTotal)})
                </MenuItem>
              ))}
            </TextField>
            <TextField
              required
              label="Adjustment Reason"
              size="small"
              multiline
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                required
                fullWidth
                type="number"
                size="small"
                label="Taxable Adjustment (₹)"
                value={subtotal}
                onChange={(e) => setSubtotal(Number(e.target.value) || 0)}
              />
              <TextField
                select
                fullWidth
                size="small"
                label="GST %"
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
              >
                {GST_RATES.map((r) => (
                  <MenuItem key={r} value={r}>
                    {r}%
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          </Stack>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="submit" form="note-form" variant="contained">
            Issue Note
          </Button>
        </DialogActions>
      </Dialog>
    </PageContainer>
  );
};
