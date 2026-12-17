import React from 'react';
import { Button, Card, CardContent, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PublishIcon from '@mui/icons-material/Publish';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { templateService } from '@/services/templateService';
import { DataTable, type DataTableColumn } from '@/shared/components/DataTable';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { TemplateVersionSummary } from '@/types';
import { formatDateTime } from '@/utils/formatters';

export const TemplateVersionsPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const { data: template, isLoading } = useQuery({
    queryKey: ['template', id],
    queryFn: () => templateService.getTemplateById(id || ''),
    enabled: Boolean(id),
  });

  const handleRollbackPublish = async (ver: TemplateVersionSummary) => {
    if (!user || !template) return;
    await templateService.restoreVersion(template.id, ver.id, user);
    await queryClient.invalidateQueries({ queryKey: ['template', id] });
    showToast(`Published new version based on v${ver.versionNumber}`, 'success');
  };

  const columns: DataTableColumn<TemplateVersionSummary>[] = [
    { id: 'ver', label: 'Version', render: (r) => <Typography fontWeight={700}>v{r.versionNumber}</Typography> },
    { id: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { id: 'author', label: 'Author', render: (r) => r.createdByName },
    { id: 'pub', label: 'Published By', render: (r) => r.publishedByName || '—' },
    { id: 'date', label: 'Timestamp', render: (r) => formatDateTime(r.publishedAt || r.createdAt) },
    { id: 'note', label: 'Change Note', render: (r) => r.changeNote || '—' },
    {
      id: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) =>
        hasPermission('templates:publish') && r.status !== 'PUBLISHED' ? (
          <Button size="small" startIcon={<PublishIcon />} onClick={() => handleRollbackPublish(r)}>
            Promote to Active
          </Button>
        ) : null,
    },
  ];

  return (
    <PageContainer
      title={`Version History — ${template?.name || ''}`}
      subtitle="Historical invoices stay bound to the exact template version active when issued."
      breadcrumbs={[{ label: 'Templates', to: '/templates' }, { label: 'Versions' }]}
      actions={
        <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/templates')}>
          Back to Gallery
        </Button>
      }
    >
      {template ? (
        <DataTable
          rows={[...template.versions].sort((a, b) => b.versionNumber - a.versionNumber)}
          columns={columns}
          getRowId={(r) => r.id}
          loading={isLoading}
        />
      ) : (
        <Card>
          <CardContent>
            <Typography>Loading template versions...</Typography>
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
};
