import React, { useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import AddIcon from '@mui/icons-material/Add';
import DesignServicesOutlinedIcon from '@mui/icons-material/DesignServicesOutlined';
import PeopleOutlineIcon from '@mui/icons-material/PeopleOutline';
import BarChartOutlinedIcon from '@mui/icons-material/BarChartOutlined';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { PageContainer } from '@/layouts/PageContainer';
import { dashboardService } from '@/services/companyService';
import { StatCard } from '@/shared/components/StatCard';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatCurrency, formatDate, formatDateTime } from '@/utils/formatters';

const PIE_COLORS = ['#16A34A', '#2563EB', '#F59E0B', '#DC2626'];

export const DashboardPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [preset, setPreset] = useState('THIS_MONTH');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const { data: metrics, isLoading } = useQuery({
    queryKey: ['dashboard', user?.id, preset, customFrom, customTo],
    queryFn: () => dashboardService.getMetrics(user!, { preset, from: customFrom, to: customTo }),
    enabled: Boolean(user),
  });

  return (
    <PageContainer
      title={`Welcome, ${user?.name || ''}`}
      subtitle={`${user?.roleName} Overview • Single-company billing & compliance command center`}
      actions={
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <TextField
            select
            size="small"
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="TODAY">Today</MenuItem>
            <MenuItem value="LAST_7_DAYS">Last 7 Days</MenuItem>
            <MenuItem value="LAST_30_DAYS">Last 30 Days</MenuItem>
            <MenuItem value="THIS_MONTH">This Month</MenuItem>
            <MenuItem value="PREV_MONTH">Previous Month</MenuItem>
            <MenuItem value="FINANCIAL_YEAR">Financial Year</MenuItem>
            <MenuItem value="CUSTOM">Custom Range</MenuItem>
          </TextField>
          {preset === 'CUSTOM' && (
            <>
              <TextField size="small" type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
              <TextField size="small" type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
            </>
          )}
          {hasPermission('invoices:write_draft') && (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/invoices/new')}>
              Create Invoice
            </Button>
          )}
        </Stack>
      }
    >
      {/* KPI Cards */}
      <Grid container spacing={2.5} mb={3}>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard
            title="Total Invoices"
            value={metrics?.totalInvoices ?? 0}
            subtitle={`${metrics?.draftCount ?? 0} drafts pending`}
            icon={<ReceiptLongIcon />}
            loading={isLoading}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard
            title="Total Invoice Value"
            value={formatCurrency(metrics?.totalInvoiceValue ?? 0)}
            subtitle="Issued invoices in scope"
            icon={<CurrencyRupeeIcon />}
            accent="primary.main"
            loading={isLoading}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard
            title="Paid Amount"
            value={formatCurrency(metrics?.paidAmount ?? 0)}
            subtitle={`Outstanding: ${formatCurrency(metrics?.outstandingAmount ?? 0)}`}
            icon={<CheckCircleOutlineIcon />}
            accent="success.main"
            loading={isLoading}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard
            title="Overdue Invoices"
            value={metrics?.overdueCount ?? 0}
            subtitle={`Overdue: ${formatCurrency(metrics?.overdueAmount ?? 0)}`}
            icon={<WarningAmberIcon />}
            accent="error.main"
            loading={isLoading}
          />
        </Grid>
      </Grid>

      {/* Quick Actions */}
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ py: 2 }}>
          <Typography variant="subtitle2" color="text.secondary" mb={1.5}>
            QUICK ACTIONS
          </Typography>
          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
            {hasPermission('invoices:write_draft') && (
              <Button variant="outlined" startIcon={<AddIcon />} onClick={() => navigate('/invoices/new')}>
                Create Invoice
              </Button>
            )}
            <Button variant="outlined" startIcon={<DesignServicesOutlinedIcon />} onClick={() => navigate('/templates')}>
              Browse Templates ({metrics?.publishedTemplatesCount ?? 0})
            </Button>
            {hasPermission('customers:read') && (
              <Button variant="outlined" startIcon={<PeopleOutlineIcon />} onClick={() => navigate('/customers')}>
                Customers
              </Button>
            )}
            {hasPermission('reports:financial') && (
              <Button variant="outlined" startIcon={<BarChartOutlinedIcon />} onClick={() => navigate('/reports')}>
                Generate Reports
              </Button>
            )}
            {hasPermission('templates:write') && (
              <Button variant="contained" color="secondary" onClick={() => navigate('/templates/builder/new')}>
                Open Template Builder
              </Button>
            )}
          </Stack>
        </CardContent>
      </Card>

      {/* Charts */}
      <Grid container spacing={2.5} mb={3}>
        <Grid size={{ xs: 12, lg: 8 }}>
          <Card sx={{ height: 340 }}>
            <CardContent sx={{ height: '100%' }}>
              <Typography variant="h6" mb={2}>
                Monthly Invoice & Collection Trends
              </Typography>
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={metrics?.monthlyTrends ?? []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <RechartsTooltip />
                  <Area type="monotone" dataKey="invoiced" name="Invoiced (₹)" stroke="#155EEF" fill="#155EEF33" />
                  <Area type="monotone" dataKey="collected" name="Collected (₹)" stroke="#16A34A" fill="#16A34A33" />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 4 }}>
          <Card sx={{ height: 340 }}>
            <CardContent sx={{ height: '100%' }}>
              <Typography variant="h6" mb={1}>
                Payment Status Breakdown
              </Typography>
              <ResponsiveContainer width="100%" height={210}>
                <PieChart>
                  <Pie
                    data={metrics?.paymentStatusBreakdown ?? []}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {(metrics?.paymentStatusBreakdown ?? []).map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <RechartsTooltip />
                </PieChart>
              </ResponsiveContainer>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap justifyContent="center">
                {(metrics?.paymentStatusBreakdown ?? []).map((b, idx) => (
                  <Chip
                    key={b.name}
                    size="small"
                    label={`${b.name}: ${b.value}`}
                    sx={{ borderColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                    variant="outlined"
                  />
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Recent Invoices & Recent Activities */}
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Card>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5}>
                <Typography variant="h6">Recent Invoices</Typography>
                <Button size="small" onClick={() => navigate('/invoices')}>
                  View All
                </Button>
              </Stack>
              <List disablePadding>
                {(metrics?.recentInvoices ?? []).map((inv) => (
                  <ListItem
                    key={inv.id}
                    divider
                    sx={{ px: 0, cursor: 'pointer' }}
                    onClick={() => navigate(`/invoices/${inv.id}/preview`)}
                  >
                    <ListItemText
                      primary={`${inv.invoiceNumber || 'DRAFT'} — ${inv.customerName}`}
                      secondary={`${formatDate(inv.invoiceDate)} • Created by ${inv.createdByName}`}
                    />
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="body2" fontWeight={700}>
                        {formatCurrency(inv.breakdown.grandTotal, inv.currencyCode)}
                      </Typography>
                      <StatusBadge status={inv.documentStatus === 'DRAFT' ? 'DRAFT' : inv.paymentStatus} />
                    </Stack>
                  </ListItem>
                ))}
              </List>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <Card>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5}>
                <Typography variant="h6">Recent Activities</Typography>
                {hasPermission('audit:read') && (
                  <Button size="small" onClick={() => navigate('/admin/audit-logs')}>
                    Audit Logs
                  </Button>
                )}
              </Stack>
              <List disablePadding>
                {(metrics?.recentActivities ?? []).map((act) => (
                  <ListItem key={act.id} divider sx={{ px: 0 }}>
                    <ListItemText
                      primary={act.summary}
                      secondary={`${act.actorName} (${act.actorRole}) • ${formatDateTime(act.createdAt)}`}
                      primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                      secondaryTypographyProps={{ variant: 'caption' }}
                    />
                  </ListItem>
                ))}
              </List>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </PageContainer>
  );
};
