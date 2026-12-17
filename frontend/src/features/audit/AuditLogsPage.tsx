import React, { useMemo, useState } from 'react';
import { Box, Drawer, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { PageContainer } from '@/layouts/PageContainer';
import { auditService } from '@/services/reportService';
import { DataTable, type DataTableColumn } from '@/shared/components/DataTable';
import type { AuditLogEntry } from '@/types';
import { formatDateTime } from '@/utils/formatters';

export const AuditLogsPage: React.FC = () => {
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: auditService.listAuditLogs,
  });

  const filtered = useMemo(
    () => (entityFilter === 'ALL' ? logs : logs.filter((l) => l.entityType === entityFilter)),
    [logs, entityFilter]
  );

  const columns: DataTableColumn<AuditLogEntry>[] = [
    { id: 'time', label: 'Timestamp', sortValue: (r) => r.createdAt, render: (r) => formatDateTime(r.createdAt) },
    {
      id: 'actor',
      label: 'Actor',
      render: (r) => (
        <Box>
          <Typography variant="body2" fontWeight={600}>{r.actorName}</Typography>
          <Typography variant="caption" color="text.secondary">{r.actorRole}</Typography>
        </Box>
      ),
    },
    { id: 'action', label: 'Action', render: (r) => <code>{r.action}</code> },
    { id: 'entity', label: 'Entity', render: (r) => r.entityType },
    { id: 'summary', label: 'Summary', render: (r) => r.summary },
    { id: 'ip', label: 'IP', render: (r) => r.ipAddress },
  ];

  return (
    <PageContainer
      title="Audit Logs & Activity History"
      subtitle="Immutable trail of authentication, template publishing, invoice issuance, payments, and administrative changes."
      breadcrumbs={[{ label: 'Administration' }, { label: 'Audit Logs' }]}
    >
      <DataTable
        rows={filtered}
        columns={columns}
        getRowId={(r) => r.id}
        loading={isLoading}
        searchPlaceholder="Search actor, action, summary..."
        searchFilter={(r, q) =>
          r.actorName.toLowerCase().includes(q) ||
          r.action.toLowerCase().includes(q) ||
          r.summary.toLowerCase().includes(q)
        }
        toolbarExtra={
          <TextField
            select
            size="small"
            label="Entity Type"
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="ALL">All Entities</MenuItem>
            <MenuItem value="INVOICE">Invoices</MenuItem>
            <MenuItem value="TEMPLATE">Templates</MenuItem>
            <MenuItem value="PAYMENT">Payments</MenuItem>
            <MenuItem value="USER">Employees</MenuItem>
            <MenuItem value="ROLE">Roles</MenuItem>
            <MenuItem value="COMPANY">Company</MenuItem>
          </TextField>
        }
        onRowClick={(r) => setSelected(r)}
      />

      <Drawer anchor="right" open={Boolean(selected)} onClose={() => setSelected(null)}>
        <Box sx={{ width: { xs: 320, sm: 440 }, p: 3 }}>
          <Typography variant="h6" gutterBottom>Audit Record Details</Typography>
          {selected && (
            <Stack spacing={1.5}>
              <Typography variant="body2"><strong>Action:</strong> {selected.action}</Typography>
              <Typography variant="body2"><strong>Actor:</strong> {selected.actorName} ({selected.actorRole})</Typography>
              <Typography variant="body2"><strong>Timestamp:</strong> {formatDateTime(selected.createdAt)}</Typography>
              <Typography variant="body2"><strong>IP Address:</strong> {selected.ipAddress}</Typography>
              <Typography variant="body2"><strong>Summary:</strong> {selected.summary}</Typography>
              {selected.beforeState && (
                <Box>
                  <Typography variant="caption" fontWeight={700}>Before State</Typography>
                  <Box component="pre" sx={{ p: 1.5, bgcolor: 'action.hover', borderRadius: 1, fontSize: '0.75rem', overflowX: 'auto' }}>
                    {JSON.stringify(selected.beforeState, null, 2)}
                  </Box>
                </Box>
              )}
              {selected.afterState && (
                <Box>
                  <Typography variant="caption" fontWeight={700}>After State</Typography>
                  <Box component="pre" sx={{ p: 1.5, bgcolor: 'action.hover', borderRadius: 1, fontSize: '0.75rem', overflowX: 'auto' }}>
                    {JSON.stringify(selected.afterState, null, 2)}
                  </Box>
                </Box>
              )}
            </Stack>
          )}
        </Box>
      </Drawer>
    </PageContainer>
  );
};
