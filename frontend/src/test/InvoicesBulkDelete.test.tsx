import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { InvoicesListPage } from '@/features/invoices/InvoicesListPage';
import { AuthProvider } from '@/contexts/AuthContext';
import { AppThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { getMockDb, resetMockDb, saveMockDb } from '@/services/mockDb';

function renderInvoicesPageAs(userId: string) {
  localStorage.setItem('invoiceflow_session_user_id', userId);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <AppThemeProvider>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/invoices']}>
              <InvoicesListPage />
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </AppThemeProvider>
  );
}

describe('Invoices Selection & Bulk Deletion / Voiding Management', () => {
  it('allows Company Admin to select draft invoices, preview details in confirmation modal, and delete them safely', async () => {
    resetMockDb();
    const db = getMockDb();
    const draftBase = db.invoices.find((i) => i.documentStatus === 'DRAFT') || db.invoices[0];
    // Ensure 2 clean DRAFT invoices exist
    const draft1 = {
      ...JSON.parse(JSON.stringify(draftBase)),
      id: 'inv-bulk-draft-1',
      invoiceNumber: null,
      documentStatus: 'DRAFT' as const,
      paymentStatus: 'UNPAID' as const,
      customerName: 'Bulk Draft Alpha',
    };
    const draft2 = {
      ...JSON.parse(JSON.stringify(draftBase)),
      id: 'inv-bulk-draft-2',
      invoiceNumber: null,
      documentStatus: 'DRAFT' as const,
      paymentStatus: 'UNPAID' as const,
      customerName: 'Bulk Draft Beta',
    };
    db.invoices = [draft1, draft2, ...db.invoices.filter((i) => i.documentStatus === 'ISSUED')];
    saveMockDb(db);

    const user = userEvent.setup({ delay: null });
    renderInvoicesPageAs('user-admin');

    await waitFor(() => {
      expect(screen.getByText('Bulk Draft Alpha')).toBeInTheDocument();
      expect(screen.getByText('Bulk Draft Beta')).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText('Select row inv-bulk-draft-1'));
    await user.click(screen.getByLabelText('Select row inv-bulk-draft-2'));

    expect(screen.getByText('Selected: 2 invoices')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Delete Selected \(2 Drafts\)/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Confirm Invoice Deletion')).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Are you sure you want to delete the selected 2 draft invoices\? This action cannot be undone\./i)
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Bulk Draft Alpha')).toBeInTheDocument();
    expect(within(dialog).getByText('Bulk Draft Beta')).toBeInTheDocument();

    // Cancel keeps records intact
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Bulk Draft Alpha')).toBeInTheDocument();

    // Confirm Delete permanently removes drafts
    await user.click(screen.getByRole('button', { name: /Delete Selected \(2 Drafts\)/i }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Confirm Delete' }));

    await waitFor(() => {
      expect(screen.queryByText('Bulk Draft Alpha')).not.toBeInTheDocument();
      expect(screen.queryByText('Bulk Draft Beta')).not.toBeInTheDocument();
    });
  }, 30000);

  it('prevents Employee from deleting selected drafts while showing Void / Cancel modal for Admin on issued invoices', async () => {
    resetMockDb();
    const db = getMockDb();
    const issuedInv = db.invoices.find((i) => i.documentStatus === 'ISSUED')!;
    expect(issuedInv).toBeDefined();

    // Employee sees checkbox but no Delete Selected button
    const user = userEvent.setup({ delay: null });
    const empView = renderInvoicesPageAs('user-emp');

    const empDraft = db.invoices.find((i) => i.createdById === 'user-emp' && i.documentStatus === 'DRAFT');
    if (empDraft) {
      await waitFor(() => expect(screen.getByLabelText(`Select row ${empDraft.id}`)).toBeInTheDocument());
      await user.click(screen.getByLabelText(`Select row ${empDraft.id}`));
      expect(screen.queryByRole('button', { name: /Delete Selected/i })).not.toBeInTheDocument();
    }
    empView.unmount();

    // Admin selecting Issued invoice sees "Void / Cancel Invoice" dialog rather than Delete
    renderInvoicesPageAs('user-admin');
    await waitFor(() => expect(screen.getByLabelText(`Select row ${issuedInv.id}`)).toBeInTheDocument());
    await user.click(screen.getByLabelText(`Select row ${issuedInv.id}`));
    expect(screen.queryByRole('button', { name: /Delete Selected/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Void \/ Cancel Selected/i }));

    const voidDialog = await screen.findByRole('dialog');
    expect(within(voidDialog).getByRole('heading', { name: /Void \/ Cancel Invoice/i })).toBeInTheDocument();
  }, 30000);
});
