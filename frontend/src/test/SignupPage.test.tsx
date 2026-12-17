import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { LoginPage } from '@/features/auth/LoginPage';
import { SignupPage } from '@/features/auth/SignupPage';
import { resetMockDb } from '@/services/mockDb';

describe('SignupPage & LoginPage Sign Up flow', () => {
  it('displays Create New Account option on LoginPage and validates/registers an Employee on SignupPage', async () => {
    resetMockDb();
    const user = userEvent.setup();

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/dashboard" element={<div>Dashboard Landing</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    const signupBtn = await screen.findByRole('link', { name: /Create New Account \(Sign Up\)/i });
    await user.click(signupBtn);

    expect(await screen.findByText(/Create Account \(Sign Up\)/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Full Name/i), 'Suresh Babu');
    await user.type(screen.getByLabelText(/Email Address/i), 'suresh.signup@example.com');
    await user.type(screen.getByLabelText(/^Password/i), 'StrongPass@123');
    await user.type(screen.getByLabelText(/Confirm Password/i), 'WrongMatch@123');
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();

    const confirmInput = screen.getByLabelText(/Confirm Password/i);
    await user.clear(confirmInput);
    await user.type(confirmInput, 'StrongPass@123');
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(screen.getByText('Dashboard Landing')).toBeInTheDocument();
    });
  });
});
