import React, { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Grid2 as Grid,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import PrintIcon from '@mui/icons-material/Print';
import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { reportService } from '@/services/reportService';
import { StatCard } from '@/shared/components/StatCard';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatCurrency, formatDate } from '@/utils/formatters';

export const ReportsPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState(0);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data: bundle } = useQuery({
    queryKey: ['reports', from, to],
    queryFn: () => reportService.getReportsBundle({ from, to }),
  });

  const exportCsv = () => {
    if (!bundle) return;
    const headers = ['Invoice Number', 'Customer', 'Date', 'Taxable', 'Total Tax', 'Grand Total', 'Paid', 'Outstanding', 'Payment Status'];
    const rows = bundle.allIssuedInvoices.map((i) => [
      i.invoiceNumber || '',
      `"${i.customerName}"`,
      i.invoiceDate,
      i.breakdown.taxableAmount,
      i.breakdown.totalTaxAmount,
      i.breakdown.grandTotal,
      i.paidAmount.toFixed(2),
      i.outstandingAmount.toFixed(2),
      i.paymentStatus,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `invoice-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported CSV report', 'success');
  };

  return (
    <PageContainer
      title="Reports & Analytics"
      subtitle="Sales, invoice register, customer balances, GST operational summary, payment collection, and overdue reports."
      breadcrumbs={[{ label: 'Reports & Analytics' }]}
      actions={
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <TextField size="small" type="date" label="From" InputLabelProps={{ shrink: true }} value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField size="small" type="date" label="To" InputLabelProps={{ shrink: true }} value={to} onChange={(e) => setTo(e.target.value)} />
          {hasPermission('reports:export') && (
            <>
              <Button variant="outlined" startIcon={<DownloadIcon />} onClick={exportCsv}>
                Export CSV
              </Button>
              <Button variant="outlined" startIcon={<PrintIcon />} onClick={() => window.print()}>
                Print / PDF
              </Button>
            </>
          )}
        </Stack>
      }
    >
      <Grid container spacing={2.5} mb={3}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard title="Total Sales Value" value={formatCurrency(bundle?.salesSummary.totalInvoiced ?? 0)} icon={<CurrencyRupeeIcon />} />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard title="Taxable Turnover" value={formatCurrency(bundle?.salesSummary.totalTaxable ?? 0)} icon={<ReceiptLongIcon />} />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <StatCard title="Total GST Collected" value={formatCurrency(bundle?.salesSummary.totalGst ?? 0)} icon={<AccountBalanceIcon />} />
        </Grid>
      </Grid>

      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}>
          <Tab label="Sales & Invoice Report" />
          <Tab label="GST Summary" />
          <Tab label="Customer & Outstanding" />
          <Tab label="Payment Collection" />
          <Tab label="Overdue Report" />
        </Tabs>

        <CardContent>
          {tab === 0 && (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Invoice #</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Date</TableCell>
                  <TableCell align="right">Taxable</TableCell>
                  <TableCell align="right">GST</TableCell>
                  <TableCell align="right">Grand Total</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(bundle?.allIssuedInvoices ?? []).map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell>{inv.invoiceNumber}</TableCell>
                    <TableCell>{inv.customerName}</TableCell>
                    <TableCell>{formatDate(inv.invoiceDate)}</TableCell>
                    <TableCell align="right">{formatCurrency(inv.breakdown.taxableAmount)}</TableCell>
                    <TableCell align="right">{formatCurrency(inv.breakdown.totalTaxAmount)}</TableCell>
                    <TableCell align="right">{formatCurrency(inv.breakdown.grandTotal)}</TableCell>
                    <TableCell><StatusBadge status={inv.paymentStatus} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {tab === 1 && (
            <>
              <Alert severity="info" sx={{ mb: 2 }}>
                Operational GST summary for internal review. Official GST filing (GSTR-1/3B) and e-invoicing require separate statutory integration (PRD §16.3).
              </Alert>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Tax Regime / Mode</TableCell>
                    <TableCell align="right">Taxable Value</TableCell>
                    <TableCell align="right">CGST</TableCell>
                    <TableCell align="right">SGST</TableCell>
                    <TableCell align="right">IGST</TableCell>
                    <TableCell align="right">Total Tax</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(bundle?.gstByMode ?? []).map((g) => (
                    <TableRow key={g.mode}>
                      <TableCell>{g.mode.replace(/_/g, ' ')}</TableCell>
                      <TableCell align="right">{formatCurrency(g.taxable)}</TableCell>
                      <TableCell align="right">{formatCurrency(g.cgst)}</TableCell>
                      <TableCell align="right">{formatCurrency(g.sgst)}</TableCell>
                      <TableCell align="right">{formatCurrency(g.igst)}</TableCell>
                      <TableCell align="right">{formatCurrency(g.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}

          {tab === 2 && (
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 6 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Customer</TableCell>
                      <TableCell align="right">Invoices</TableCell>
                      <TableCell align="right">Total Billed</TableCell>
                      <TableCell align="right">Outstanding</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(bundle?.customerSummary ?? []).map((c) => (
                      <TableRow key={c.customerName}>
                        <TableCell>{c.customerName}</TableCell>
                        <TableCell align="right">{c.invoices}</TableCell>
                        <TableCell align="right">{formatCurrency(c.totalBilled)}</TableCell>
                        <TableCell align="right">{formatCurrency(c.outstanding)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <Typography variant="subtitle2" mb={1}>Customer Billing Comparison</Typography>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={bundle?.customerSummary ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="customerName" hide />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="totalBilled" name="Billed (₹)" fill="#155EEF" />
                    <Bar dataKey="outstanding" name="Outstanding (₹)" fill="#F59E0B" />
                  </BarChart>
                </ResponsiveContainer>
              </Grid>
            </Grid>
          )}

          {tab === 3 && (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Payment Method</TableCell>
                  <TableCell align="right">Transactions</TableCell>
                  <TableCell align="right">Total Collected</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(bundle?.paymentSummary ?? []).map((p) => (
                  <TableRow key={p.method}>
                    <TableCell>{p.method.replace('_', ' ')}</TableCell>
                    <TableCell align="right">{p.count}</TableCell>
                    <TableCell align="right">{formatCurrency(p.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {tab === 4 && (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Invoice #</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Due Date</TableCell>
                  <TableCell align="right">Overdue Amount</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(bundle?.overdueInvoices ?? []).map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell>{inv.invoiceNumber}</TableCell>
                    <TableCell>{inv.customerName}</TableCell>
                    <TableCell>{formatDate(inv.dueDate)}</TableCell>
                    <TableCell align="right">{formatCurrency(inv.outstandingAmount)}</TableCell>
                    <TableCell><StatusBadge status={inv.paymentStatus} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
};
