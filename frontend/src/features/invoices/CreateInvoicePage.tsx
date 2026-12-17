import React from 'react';
import { Button, Card, CardActions, CardContent, Chip, Grid2 as Grid, Stack, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { companyService } from '@/services/companyService';
import { customerService } from '@/services/customerService';
import { invoiceService } from '@/services/invoiceService';
import { paymentService } from '@/services/paymentService';
import { productService } from '@/services/productService';
import { templateService } from '@/services/templateService';
import { DynamicFormRenderer, type InitialSettlementInput } from '@/shared/components/DynamicFormRenderer';
import { LoadingSkeleton } from '@/shared/components/LoadingSkeleton';

export const CreateInvoicePage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const templateId = params.get('templateId');
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const { data: publishedTemplates = [], isLoading: loadingTemplates } = useQuery({
    queryKey: ['templates', 'published-only'],
    queryFn: () => templateService.listTemplates(false),
    enabled: Boolean(user),
  });

  const selectedTemplate = publishedTemplates.find((t) => t.id === templateId);

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: companyService.getCompanyProfile,
    enabled: Boolean(user),
  });
  const { data: customers = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: customerService.listCustomers,
    enabled: Boolean(user),
  });
  const { data: products = [] } = useQuery({
    queryKey: ['products', user?.id],
    queryFn: () => productService.listProducts(user!),
    enabled: Boolean(user),
  });

  if (loadingTemplates || !company) {
    return (
      <PageContainer title="Create Invoice">
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (!selectedTemplate) {
    return (
      <PageContainer
        title="Select an Invoice Template"
        subtitle="Each published template dynamically generates its own input sections, conditional fields, and GST rules."
        breadcrumbs={[{ label: 'Invoices', to: '/invoices' }, { label: 'Select Template' }]}
      >
        <Grid container spacing={2.5}>
          {publishedTemplates.map((tmpl) => (
            <Grid key={tmpl.id} size={{ xs: 12, md: 6, lg: 4 }}>
              <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                <CardContent sx={{ flex: 1 }}>
                  <Stack direction="row" spacing={1} mb={1}>
                    <Chip size="small" label={tmpl.paperSize} />
                    <Chip size="small" label={tmpl.supportsGst ? 'GST' : 'Non-GST'} color={tmpl.supportsGst ? 'primary' : 'default'} variant="outlined" />
                  </Stack>
                  <Typography variant="h6" gutterBottom>{tmpl.name}</Typography>
                  <Typography variant="body2" color="text.secondary">{tmpl.description}</Typography>
                </CardContent>
                <CardActions sx={{ px: 2, pb: 2 }}>
                  <Button
                    variant="contained"
                    fullWidth
                    startIcon={<PlayArrowIcon />}
                    onClick={() => setParams({ templateId: tmpl.id })}
                  >
                    Generate Using This Template
                  </Button>
                </CardActions>
              </Card>
            </Grid>
          ))}
        </Grid>
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={`New Invoice — ${selectedTemplate.name}`}
      subtitle={`Schema v${selectedTemplate.versionNumber} • Fields, conditional rules, and GST calculations are driven by template configuration.`}
      breadcrumbs={[{ label: 'Invoices', to: '/invoices' }, { label: 'Create Invoice' }]}
      actions={
        <Button startIcon={<ArrowBackIcon />} onClick={() => setParams({})}>
          Switch Template
        </Button>
      }
    >
      <DynamicFormRenderer
        template={selectedTemplate}
        company={company}
        customers={customers}
        products={products}
        canRecordPayment={hasPermission('payments:write')}
        canRecordPartialPayment={hasPermission('payments:partial') || user?.roleCode === 'COMPANY_ADMIN'}
        canMarkPaid={hasPermission('payments:mark_paid') || user?.roleCode === 'COMPANY_ADMIN'}
        canSaveCustomer={hasPermission('customers:write')}
        onCustomerCreated={() => queryClient.invalidateQueries({ queryKey: ['customers'] })}
        onSaveDraft={async (payload) => {
          const saved = await invoiceService.saveDraft(payload, user!);
          await queryClient.invalidateQueries({ queryKey: ['invoices'] });
          showToast('Invoice draft saved', 'success');
          navigate(`/invoices/${saved.id}/edit`, { replace: true });
          return saved;
        }}
        onFinalize={async (invoiceId, initialPayment?: InitialSettlementInput) => {
          const issued = await invoiceService.finalizeInvoice(invoiceId, user!);
          if (
            initialPayment &&
            initialPayment.paymentStatus !== 'UNPAID' &&
            initialPayment.amount > 0 &&
            hasPermission('payments:write')
          ) {
            await paymentService.recordPayment(
              {
                invoiceId: issued.id,
                paymentDate: initialPayment.paymentDate,
                amount: initialPayment.amount,
                paymentMethod: initialPayment.paymentMethod,
                transactionReference: initialPayment.transactionReference || '',
                notes: 'Recorded at invoice issuance',
              },
              user!
            );
            await queryClient.invalidateQueries({ queryKey: ['payments'] });
            await queryClient.invalidateQueries({ queryKey: ['customers'] });
          }
          await queryClient.invalidateQueries({ queryKey: ['invoices'] });
          showToast(`Issued invoice ${issued.invoiceNumber}`, 'success');
          navigate(`/invoices/${issued.id}/preview`);
        }}
      />
    </PageContainer>
  );
};
