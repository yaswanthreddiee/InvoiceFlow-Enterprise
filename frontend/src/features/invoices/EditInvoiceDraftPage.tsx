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
import { paymentService } from '@/services/paymentService';
import { productService } from '@/services/productService';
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
  });

  const { data: company } = useQuery({ queryKey: ['company'], queryFn: companyService.getCompanyProfile });
  const { data: customers = [] } = useQuery({ queryKey: ['customers'], queryFn: customerService.listCustomers });
  const { data: products = [] } = useQuery({
    queryKey: ['products', user?.id],
    queryFn: () => productService.listProducts(user!),
    enabled: Boolean(user),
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
        products={products}
        initialInvoice={invoice}
        canRecordPayment={hasPermission('payments:write')}
        canRecordPartialPayment={hasPermission('payments:partial') || user?.roleCode === 'COMPANY_ADMIN'}
        canMarkPaid={hasPermission('payments:mark_paid') || user?.roleCode === 'COMPANY_ADMIN'}
        canSaveCustomer={hasPermission('customers:write')}
        onCustomerCreated={() => queryClient.invalidateQueries({ queryKey: ['customers'] })}
        onSaveDraft={async (payload) => {
          const saved = await invoiceService.saveDraft(payload, user!);
          await queryClient.invalidateQueries({ queryKey: ['invoice', id] });
          await queryClient.invalidateQueries({ queryKey: ['invoices'] });
          showToast('Draft updated', 'success');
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
