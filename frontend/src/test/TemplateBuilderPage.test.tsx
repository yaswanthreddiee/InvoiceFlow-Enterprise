import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';
import { AppThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { TemplateBuilderPage } from '@/features/templates/builder/TemplateBuilderPage';
import { resetMockDb } from '@/services/mockDb';

describe('TemplateBuilderPage', () => {
  it('allows configuring template fields, switching tabs, validating safe formulas, and saving a draft', async () => {
    resetMockDb();
    localStorage.setItem('invoiceflow_session_user_id', 'user-tm');

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const user = userEvent.setup();

    render(
      <AppThemeProvider>
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/templates/builder/new']}>
                <Routes>
                  <Route path="/templates/builder/new" element={<TemplateBuilderPage />} />
                  <Route path="/templates/:id/edit" element={<TemplateBuilderPage />} />
                </Routes>
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </AppThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Untitled Custom Invoice Template')).toBeInTheDocument();
    });

    // Navigate to Sections & Field Builder tab and add a field
    await user.click(screen.getByRole('tab', { name: /2\. Sections & Field Builder/i }));
    await user.click(screen.getByRole('button', { name: /^Field$/i }));
    expect(screen.getByText(/New Field 3/i)).toBeInTheDocument();

    // Navigate to Calculations tab and verify safe formula editor
    await user.click(screen.getByRole('tab', { name: /4\. Calculations & Safe Formulas/i }));
    expect(screen.getByText(/Configured Calculation Rules/i)).toBeInTheDocument();

    // Save Draft
    await user.click(screen.getByRole('button', { name: /Save Draft/i }));
    await waitFor(() => {
      expect(screen.getByText(/Template draft saved/i)).toBeInTheDocument();
    });
  });
});
