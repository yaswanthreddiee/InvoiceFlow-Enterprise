import React from 'react';
import { FormControl, InputLabel, MenuItem, Select, Stack } from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { companyService } from '@/services/companyService';
import { customerService } from '@/services/customerService';
import { invoiceService } from '@/services/invoiceService';
import { templateService } from '@/services/templateService';
import { DynamicFormRenderer, type InitialSettlementInput } from '@/shared/components/DynamicFormRenderer';
import { EmptyState } from '@/shared/components/EmptyState';
import { LoadingSkeleton } from '@/shared/components/LoadingSkeleton';

export const CreateInvoicePage: React.FC = () => {
  const [params] = useSearchParams();
  const templateId = params.get('templateId');
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const { data: publishedTemplates = [], isLoading: loadingTemplates } = useQuery({
    queryKey: ['templates', 'published-only'],
    queryFn: () => templateService.listTemplates(false),
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
  });

  // Honor explicit ?templateId= query param, otherwise default to the first published template (Tour Operator)
  const selectableTemplates = publishedTemplates.filter((t) => t.status === 'PUBLISHED');
  const activeTemplate =
    (templateId ? selectableTemplates.find((t) => t.id === templateId || t.code === templateId) : undefined) ??
    selectableTemplates.find((t) => t.code === 'TOUR_OPERATOR_GST_V1') ??
    selectableTemplates[0] ??
    publishedTemplates[0];

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: companyService.getCompanyProfile,
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
  });
  const { data: customers = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: customerService.listCustomers,
    enabled: Boolean(user && hasPermission('customers:read')),
    staleTime: 120_000,
  });

  if (loadingTemplates || !company) {
    return (
      <PageContainer title="Create Invoice">
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (!activeTemplate) {
    return (
      <PageContainer title="Create Invoice">
        <EmptyState
          title="No active invoice template found"
          description="Ensure a published invoice template is available before creating invoices."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={`New Invoice — ${activeTemplate.name}`}
      subtitle={`Schema v${activeTemplate.versionNumber} • Fields, conditional rules, and GST-inclusive calculations are driven by template configuration.`}
      breadcrumbs={[{ label: 'Invoices', to: '/invoices' }, { label: 'Create Invoice' }]}
      actions={
        selectableTemplates.length > 1 ? (
          <Stack direction="row" spacing={1} alignItems="center">
            <FormControl size="small" sx={{ minWidth: 280 }}>
              <InputLabel id="create-inv-template-label">Invoice Template</InputLabel>
              <Select
                labelId="create-inv-template-label"
                label="Invoice Template"
                value={activeTemplate.id}
                onChange={(e) => navigate(`/invoices/new?templateId=${e.target.value}`, { replace: true })}
              >
                {selectableTemplates.map((t) => (
                  <MenuItem key={t.id} value={t.id}>
                    {t.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>
        ) : undefined
      }
    >
      <DynamicFormRenderer
        key={activeTemplate.id}
        template={activeTemplate}
        company={company}
        customers={customers}
        products={[]}
        canRecordPayment={hasPermission('payments:write')}
        canRecordPartialPayment={hasPermission('payments:partial') || user?.roleCode === 'COMPANY_ADMIN'}
        canMarkPaid={hasPermission('payments:mark_paid') || user?.roleCode === 'COMPANY_ADMIN'}
        canSaveCustomer={hasPermission('customers:write')}
        onCustomerCreated={() => queryClient.invalidateQueries({ queryKey: ['customers'] })}
        onSaveDraft={async (payload) => {
          const saved = await invoiceService.saveDraft(payload, user!);
          queryClient.setQueryData(['invoice', saved.id], saved);
          await queryClient.invalidateQueries({ queryKey: ['invoices'] });
          showToast('Draft Saved Successfully', 'success');
          navigate(`/invoices/${saved.id}/edit`, { replace: true });
          return saved;
        }}
        onSaveAndFinalize={async (payload) => {
          const issued = await invoiceService.saveAndFinalize(payload, user!);
          queryClient.setQueryData(['invoice', issued.id], issued);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['invoices'] }),
            queryClient.invalidateQueries({ queryKey: ['payments'] }),
            queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
            queryClient.invalidateQueries({ queryKey: ['reports'] }),
            queryClient.invalidateQueries({ queryKey: ['company'] }),
          ]);
          showToast(`Invoice Issued Successfully (${issued.invoiceNumber})`, 'success');
          navigate(`/invoices/${issued.id}/preview`, { replace: true });
          return issued;
        }}
        onFinalize={async (invoiceId, initialPayment?: InitialSettlementInput, idempotencyKey?: string) => {
          const issued = await invoiceService.finalizeInvoice(invoiceId, user!, initialPayment, idempotencyKey);
          queryClient.setQueryData(['invoice', issued.id], issued);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['invoices'] }),
            queryClient.invalidateQueries({ queryKey: ['payments'] }),
            queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
            queryClient.invalidateQueries({ queryKey: ['company'] }),
          ]);
          showToast(`Invoice Issued Successfully (${issued.invoiceNumber})`, 'success');
          navigate(`/invoices/${issued.id}/preview`, { replace: true });
        }}
      />
    </PageContainer>
  );
};
