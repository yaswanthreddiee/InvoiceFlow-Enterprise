import React from 'react';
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

  // Always default to Tour Operator GST Tax Invoice as the active invoice template
  const tourTemplate =
    publishedTemplates.find((t) => t.code === 'TOUR_OPERATOR_GST_V1') ??
    (templateId ? publishedTemplates.find((t) => t.id === templateId) : undefined) ??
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

  if (!tourTemplate) {
    return (
      <PageContainer title="Create Invoice">
        <EmptyState
          title="No active Tour Operator invoice template found"
          description="Ensure the Tour Operator GST Tax Invoice template is published before creating invoices."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={`New Invoice — ${tourTemplate.name}`}
      subtitle={`Schema v${tourTemplate.versionNumber} • Fields, conditional rules, and GST-inclusive calculations are driven by template configuration.`}
      breadcrumbs={[{ label: 'Invoices', to: '/invoices' }, { label: 'Create Invoice' }]}
    >
      <DynamicFormRenderer
        template={tourTemplate}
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
          await queryClient.invalidateQueries({ queryKey: ['invoices'] });
          showToast('Invoice draft saved', 'success');
          navigate(`/invoices/${saved.id}/edit`, { replace: true });
          return saved;
        }}
        onFinalize={async (invoiceId, initialPayment?: InitialSettlementInput) => {
          const issued = await invoiceService.finalizeInvoice(invoiceId, user!, initialPayment);
          if (initialPayment && initialPayment.paymentStatus !== 'UNPAID' && initialPayment.amount > 0) {
            await queryClient.invalidateQueries({ queryKey: ['payments'] });
            await queryClient.invalidateQueries({ queryKey: ['customers'] });
          }
          await queryClient.invalidateQueries({ queryKey: ['invoices'] });
          await queryClient.invalidateQueries({ queryKey: ['company'] });
          showToast(`Issued invoice ${issued.invoiceNumber}`, 'success');
          navigate(`/invoices/${issued.id}/preview`);
        }}
      />
    </PageContainer>
  );
};
