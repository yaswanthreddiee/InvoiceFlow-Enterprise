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
  Stack,
  Typography,
} from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import HistoryIcon from '@mui/icons-material/History';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { TEMPLATE_CATEGORIES } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { PageContainer } from '@/layouts/PageContainer';
import { companyService } from '@/services/companyService';
import { templateService } from '@/services/templateService';
import { EmptyState } from '@/shared/components/EmptyState';
import { InvoiceDocumentPreview } from '@/shared/components/InvoiceDocumentPreview';
import { LoadingSkeleton } from '@/shared/components/LoadingSkeleton';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { InvoiceTemplate } from '@/types';
import { formatDate } from '@/utils/formatters';
import { calculateInvoicePreview } from '@/utils/safeFormulaEvaluator';

export const TemplateGalleryPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();

  const canWrite = hasPermission('templates:write');
  const canCreateInvoice = hasPermission('invoices:write_draft');

  const [previewTmpl, setPreviewTmpl] = useState<InvoiceTemplate | null>(null);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['templates', 'active-tour-operator'],
    queryFn: () => templateService.listTemplates(false),
    staleTime: 5 * 60_000,
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: companyService.getCompanyProfile,
    staleTime: 5 * 60_000,
  });

  // Keep ONLY Tour Operator GST Tax Invoice in the active template gallery
  const activeTemplates = useMemo(
    () => templates.filter((t) => t.code === 'TOUR_OPERATOR_GST_V1'),
    [templates]
  );

  const sampleCalc = useMemo(
    () =>
      calculateInvoicePreview({
        companyStateCode: company?.stateCode || '37',
        placeOfSupplyCode: company?.stateCode || '37',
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
            itemName: 'Kashmir Honeymoon Special',
            description: 'Holiday Tour Package: Hotel Accommodation, Sightseeing, Guided Transfers & Meal Plan',
            hsnSac: '998552',
            quantity: 1,
            unit: 'PKG',
            unitPrice: 50000,
            discountType: 'NONE',
            discountValue: 0,
            gstRate: 5,
            taxTreatment: 'TAXABLE',
            isTaxInclusive: true,
          },
        ],
      }),
    [company?.stateCode, previewTmpl?.supportsGst]
  );

  return (
    <PageContainer
      title="Invoice Template Gallery"
      subtitle="Primary active template configured for Tour Operator GST Tax Invoice billing."
      breadcrumbs={[{ label: 'Templates' }]}
    >
      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : activeTemplates.length === 0 ? (
        <EmptyState
          title="Tour Operator GST Tax Invoice template unavailable"
          description="Ensure TOUR_OPERATOR_GST_V1 is published in template configuration."
        />
      ) : (
        <Grid container spacing={2.5}>
          {activeTemplates.map((tmpl) => {
            const catLabel = TEMPLATE_CATEGORIES.find((c) => c.code === tmpl.category)?.label || tmpl.category;
            return (
              <Grid key={tmpl.id} size={{ xs: 12, md: 8, lg: 6 }}>
                <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <Box
                    sx={{
                      height: 8,
                      bgcolor: tmpl.accentColor || '#0B6E4F',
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
                      <Chip label="GST Inclusive" size="small" color="info" variant="outlined" />
                      <Chip label="Prefix: INV-VIS-876" size="small" variant="outlined" />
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
                          startIcon={<HistoryIcon />}
                          onClick={() => navigate(`/templates/${tmpl.id}/versions`)}
                        >
                          Versions
                        </Button>
                      </>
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
              invoiceNumber="INV-VIS-876ABC"
              invoiceDate={new Date().toISOString().slice(0, 10)}
              dueDate={new Date().toISOString().slice(0, 10)}
              placeOfSupplyCode={company.stateCode || '37'}
              currencyCode={previewTmpl.defaultCurrency}
              isReverseCharge={false}
              dynamicFieldValues={{ package_name: 'Kashmir Honeymoon Special' }}
              items={sampleCalc.items}
              breakdown={sampleCalc.breakdown}
              zoom={0.8}
            />
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
};
