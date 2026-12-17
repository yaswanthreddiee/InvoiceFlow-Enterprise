import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';
import { AppThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { InvoicePreviewPage } from '@/features/invoices/InvoicePreviewPage';
import { invoiceService } from '@/services/invoiceService';
import { resetMockDb } from '@/services/mockDb';

describe('InvoicePreviewPage — Email-Only Sharing & Print Isolation', () => {
  it('displays only Email sharing (no WhatsApp button) and validates recipient email', async () => {
    const db = resetMockDb();
    localStorage.setItem('invoiceflow_session_user_id', 'user-admin');
    const targetInvId = db.invoices[0].id;
    const shareSpy = vi.spyOn(invoiceService, 'shareInvoiceEmail').mockResolvedValue({ messageId: 'msg-test-1' });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const user = userEvent.setup();

    render(
      <AppThemeProvider>
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={[`/invoices/${targetInvId}/preview`]}>
                <Routes>
                  <Route path="/invoices/:id/preview" element={<InvoicePreviewPage />} />
                </Routes>
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </AppThemeProvider>
    );

    const shareBtn = await screen.findByRole('button', { name: /^Share$/i });
    await user.click(shareBtn);

    expect(await screen.findByText('Share Invoice')).toBeInTheDocument();
    expect(screen.getByLabelText(/Recipient Email/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send via Email/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Close/i })).toBeInTheDocument();
    expect(screen.queryByText(/WhatsApp/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /WhatsApp/i })).not.toBeInTheDocument();

    // Invalid email must display validation error and not invoke shareInvoiceEmail
    const emailInput = screen.getByLabelText(/Recipient Email/i);
    await user.clear(emailInput);
    await user.type(emailInput, 'not-an-email');
    await user.click(screen.getByRole('button', { name: /Send via Email/i }));
    expect(await screen.findByText(/Enter a valid recipient email address/i)).toBeInTheDocument();
    expect(shareSpy).not.toHaveBeenCalled();

    // Valid email invokes email service cleanly
    await user.clear(emailInput);
    await user.type(emailInput, 'guest@example.com');
    await user.click(screen.getByRole('button', { name: /Send via Email/i }));
    await waitFor(() => {
      expect(shareSpy).toHaveBeenCalledWith(targetInvId, 'guest@example.com');
    });

    shareSpy.mockRestore();
  });
});
