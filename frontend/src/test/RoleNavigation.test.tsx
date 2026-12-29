import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '@/app/routes';
import { AuthProvider } from '@/contexts/AuthContext';
import { AppThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { resetMockDb } from '@/services/mockDb';

function renderAppAt(initialRoute: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <AppThemeProvider>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={[initialRoute]}>
              <AppRoutes />
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </AppThemeProvider>
  );
}

describe('Role-Based Navigation & Route Guards', () => {
  it('enforces Employee role navigation and blocks admin routes', async () => {
    resetMockDb();
    localStorage.removeItem('invoiceflow_session_user_id');
    const user = userEvent.setup();
    renderAppAt('/login');

    await user.click(screen.getByText(/Employee \/ Operator/i));

    await waitFor(
      () => {
        expect(screen.getByText(/Welcome, Rohan Kulkarni/i)).toBeInTheDocument();
      },
      { timeout: 15000 }
    );

    // Employee sees Create Invoice & Template Gallery, but not Customers, Products & Services, Roles & Permissions or Audit Logs
    expect(screen.getAllByText('Create Invoice').length).toBeGreaterThan(0);
    expect(screen.getByText('Template Gallery')).toBeInTheDocument();
    expect(screen.queryByText('Customers')).not.toBeInTheDocument();
    expect(screen.queryByText('Products & Services')).not.toBeInTheDocument();
    expect(screen.queryByText('Roles & Permissions')).not.toBeInTheDocument();
    expect(screen.queryByText('Audit Logs')).not.toBeInTheDocument();
  }, 20000);

  it('displays ONLY Tour Operator GST Tax Invoice in the active Template Gallery', async () => {
    resetMockDb();
    localStorage.setItem('invoiceflow_session_user_id', 'user-emp');
    renderAppAt('/templates');

    await waitFor(() => {
      expect(screen.getByText('Tour Operator GST Tax Invoice')).toBeInTheDocument();
    });
    expect(screen.queryByText('Standard B2B GST Tax Invoice')).not.toBeInTheDocument();
    expect(screen.queryByText('IT & Consulting Service Invoice')).not.toBeInTheDocument();
    expect(screen.queryByText('Proforma Estimate & Quotation')).not.toBeInTheDocument();
  });

  it('redirects unauthorized direct route navigation to /access-denied', async () => {
    resetMockDb();
    localStorage.setItem('invoiceflow_session_user_id', 'user-tm'); // Template Manager
    renderAppAt('/admin/employees');

    await waitFor(() => {
      expect(screen.getByText(/403 — Access Denied/i)).toBeInTheDocument();
    });
  });
});
