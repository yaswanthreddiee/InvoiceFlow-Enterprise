import React, { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Grid2 as Grid,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ArchiveOutlinedIcon from '@mui/icons-material/ArchiveOutlined';
import HistoryIcon from '@mui/icons-material/History';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { TEMPLATE_CATEGORIES } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { companyService } from '@/services/companyService';
import { templateService } from '@/services/templateService';
import { ConfirmDialog } from '@/shared/components/ConfirmDialog';
import { EmptyState } from '@/shared/components/EmptyState';
import { InvoiceDocumentPreview } from '@/shared/components/InvoiceDocumentPreview';
import { LoadingSkeleton } from '@/shared/components/LoadingSkeleton';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { InvoiceTemplate } from '@/types';
import { formatDate } from '@/utils/formatters';
import { calculateInvoicePreview } from '@/utils/safeFormulaEvaluator';

export const TemplateGalleryPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const canWrite = hasPermission('templates:write');
  const canArchive = hasPermission('templates:archive');
  const canCreateInvoice = hasPermission('invoices:write_draft');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [previewTmpl, setPreviewTmpl] = useState<InvoiceTemplate | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<InvoiceTemplate | null>(null);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['templates', canWrite],
    queryFn: () => templateService.listTemplates(canWrite),
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: companyService.getCompanyProfile,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (q && !t.name.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [templates, search, categoryFilter, statusFilter]);

  const handleDuplicate = async (tmpl: InvoiceTemplate) => {
    if (!user) return;
    const copy = await templateService.duplicateTemplate(tmpl.id, user);
    await queryClient.invalidateQueries({ queryKey: ['templates'] });
    showToast(`Duplicated "${tmpl.name}" as draft`, 'success');
    navigate(`/templates/${copy.id}/edit`);
  };

  const handleArchiveConfirm = async () => {
    if (!user || !archiveTarget) return;
    await templateService.updateStatus(archiveTarget.id, 'ARCHIVED', user);
    await queryClient.invalidateQueries({ queryKey: ['templates'] });
    showToast(`Archived "${archiveTarget.name}"`, 'info');
    setArchiveTarget(null);
  };

  const sampleCalc = useMemo(
    () =>
      calculateInvoicePreview({
        companyStateCode: company?.stateCode || '29',
        placeOfSupplyCode: '29',
        currencyCode: 'INR',
        isReverseCharge: false,
        supportsGst: previewTmpl?.supportsGst ?? true,
        invoiceDiscountType: 'NONE',
        invoiceDiscountValue: 0,
        additionalCharges: 0,
        roundingMode: 'HALF_UP',
        items: [
          {
            id: 'sample-1',
            itemName: 'Sample Product / Service',
            description: 'Preview line item',
            hsnSac: '998314',
            quantity: 1,
            unit: 'NOS',
            unitPrice: 10000,
            discountType: 'NONE',
            discountValue: 0,
            gstRate: 18,
            taxTreatment: 'TAXABLE',
            isTaxInclusive: false,
          },
        ],
      }),
    [company?.stateCode, previewTmpl?.supportsGst]
  );

  return (
    <PageContainer
      title="Invoice Template Gallery"
      subtitle="Browse configured invoice templates or build custom layouts, dynamic fields, and GST calculations."
      breadcrumbs={[{ label: 'Templates' }]}
      actions={
        canWrite && (
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => navigate('/templates/builder/new')}
          >
            Create Template
          </Button>
        )
      }
    >
      <Card sx={{ mb: 3, p: 2 }}>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 5 }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search templates by name or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
          </Grid>
          <Grid size={{ xs: 6, md: 4 }}>
            <TextField
              select
              fullWidth
              size="small"
              label="Category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <MenuItem value="ALL">All Categories (11)</MenuItem>
              {TEMPLATE_CATEGORIES.map((c) => (
                <MenuItem key={c.code} value={c.code}>
                  {c.label}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <TextField
              select
              fullWidth
              size="small"
              label="Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <MenuItem value="ALL">All Statuses</MenuItem>
              <MenuItem value="PUBLISHED">Published</MenuItem>
              {canWrite && <MenuItem value="DRAFT">Draft</MenuItem>}
              {canWrite && <MenuItem value="ARCHIVED">Archived</MenuItem>}
            </TextField>
          </Grid>
        </Grid>
      </Card>

      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching templates"
          description="Try clearing your category or search filter."
        />
      ) : (
        <Grid container spacing={2.5}>
          {filtered.map((tmpl) => {
            const catLabel = TEMPLATE_CATEGORIES.find((c) => c.code === tmpl.category)?.label || tmpl.category;
            return (
              <Grid key={tmpl.id} size={{ xs: 12, md: 6, lg: 4 }}>
                <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <Box
                    sx={{
                      height: 8,
                      bgcolor: tmpl.accentColor || 'primary.main',
                    }}
                  />
                  <CardContent sx={{ flex: 1 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                      <Chip label={catLabel} size="small" variant="outlined" />
                      <StatusBadge status={tmpl.status} />
                    </Stack>

                    <Typography variant="h6" gutterBottom>
                      {tmpl.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" mb={2}>
                      {tmpl.description}
                    </Typography>

                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={1}>
                      <Chip label={`v${tmpl.versionNumber}`} size="small" />
                      <Chip label={tmpl.paperSize} size="small" />
                      <Chip
                        label={tmpl.supportsGst ? 'GST Enabled' : 'Non-GST'}
                        size="small"
                        color={tmpl.supportsGst ? 'info' : 'default'}
                        variant="outlined"
                      />
                      <Chip label={`${tmpl.fields.length} Fields`} size="small" variant="outlined" />
                    </Stack>

                    <Typography variant="caption" color="text.secondary">
                      Updated {formatDate(tmpl.updatedAt)} • By {tmpl.createdByName}
                    </Typography>
                  </CardContent>

                  <CardActions sx={{ px: 2, pb: 2, pt: 0, flexWrap: 'wrap', gap: 0.5 }}>
                    <Button
                      size="small"
                      startIcon={<VisibilityOutlinedIcon />}
                      onClick={() => setPreviewTmpl(tmpl)}
                    >
                      Preview
                    </Button>
                    {canCreateInvoice && tmpl.status === 'PUBLISHED' && (
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<PlayArrowIcon />}
                        onClick={() => navigate(`/invoices/new?templateId=${tmpl.id}`)}
                      >
                        Use Template
                      </Button>
                    )}
                    {canWrite && (
                      <>
                        <Button
                          size="small"
                          startIcon={<EditOutlinedIcon />}
                          onClick={() => navigate(`/templates/${tmpl.id}/edit`)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="small"
                          startIcon={<ContentCopyIcon />}
                          onClick={() => handleDuplicate(tmpl)}
                        >
                          Duplicate
                        </Button>
                        <Button
                          size="small"
                          startIcon={<HistoryIcon />}
                          onClick={() => navigate(`/templates/${tmpl.id}/versions`)}
                        >
                          Versions
                        </Button>
                      </>
                    )}
                    {canArchive && tmpl.status !== 'ARCHIVED' && (
                      <Button
                        size="small"
                        color="error"
                        startIcon={<ArchiveOutlinedIcon />}
                        onClick={() => setArchiveTarget(tmpl)}
                      >
                        Archive
                      </Button>
                    )}
                  </CardActions>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      <Dialog open={Boolean(previewTmpl)} onClose={() => setPreviewTmpl(null)} maxWidth="lg" fullWidth>
        <DialogTitle>
          Template Layout Preview — {previewTmpl?.name}
        </DialogTitle>
        <DialogContent sx={{ bgcolor: '#F1F5F9', py: 3 }}>
          {previewTmpl && company && (
            <InvoiceDocumentPreview
              template={previewTmpl}
              company={company}
              invoiceNumber="INV/2026-27/SAMPLE"
              invoiceDate={new Date().toISOString().slice(0, 10)}
              dueDate={new Date().toISOString().slice(0, 10)}
              placeOfSupplyCode="29"
              currencyCode={previewTmpl.defaultCurrency}
              isReverseCharge={false}
              dynamicFieldValues={{}}
              items={sampleCalc.items}
              breakdown={sampleCalc.breakdown}
              zoom={0.8}
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Template"
        description={`Archiving "${archiveTarget?.name}" hides it from the employee gallery while preserving all historical invoices.`}
        confirmLabel="Archive Template"
        confirmColor="error"
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleArchiveConfirm}
      />
    </PageContainer>
  );
};
