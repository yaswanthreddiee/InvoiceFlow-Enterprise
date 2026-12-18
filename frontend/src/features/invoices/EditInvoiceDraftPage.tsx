import React from 'react';
import { Alert, Button } from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { companyService } from '@/services/companyService';
import { customerService } from '@/services/customerService';
import { invoiceService } from '@/services/invoiceService';
import { templateService } from '@/services/templateService';
import { DynamicFormRenderer, type InitialSettlementInput } from '@/shared/components/DynamicFormRenderer';
import { LoadingSkeleton } from '@/shared/components/LoadingSkeleton';

export const EditInvoiceDraftPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const { data: invoice, isLoading } = useQuery({
    queryKey: ['invoice', id],
    queryFn: () => invoiceService.getInvoiceById(id!, user!),
    enabled: Boolean(id && user),
  });

  const { data: template } = useQuery({
    queryKey: ['template', invoice?.templateId],
    queryFn: () => templateService.getTemplateById(invoice!.templateId),
    enabled: Boolean(invoice?.templateId),
    staleTime: 5 * 60_000,
  });

  const { data: company } = useQuery({
    queryKey: ['company'],
    queryFn: companyService.getCompanyProfile,
    staleTime: 5 * 60_000,
  });
  const { data: customers = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: customerService.listCustomers,
    enabled: Boolean(user && hasPermission('customers:read')),
    staleTime: 120_000,
  });

  if (isLoading || !invoice || !template || !company) {
    return (
      <PageContainer title="Resume Draft">
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (invoice.documentStatus !== 'DRAFT') {
    return (
      <PageContainer title={`Invoice ${invoice.invoiceNumber || ''}`}>
        <Alert
          severity="warning"
          action={
            <Button onClick={() => navigate(`/invoices/${invoice.id}/preview`)}>
              Open Preview
            </Button>
          }
        >
          Issued or cancelled invoices are immutable and cannot be edited directly. Use Cancel/Void or issue a Credit/Debit Note.
        </Alert>
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={`Edit Draft — ${invoice.customerName}`}
      subtitle={`Template: ${template.name} v${template.versionNumber}`}
      breadcrumbs={[{ label: 'Invoices', to: '/invoices' }, { label: 'Edit Draft' }]}
    >
      <DynamicFormRenderer
        template={template}
        company={company}
        customers={customers}
        products={[]}
        initialInvoice={invoice}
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
          return saved;
        }}
        onSaveAndFinalize={async (payload) => {
          const issued = await invoiceService.saveAndFinalize({ ...payload, id: invoice.id }, user!);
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
