import React, { lazy, Suspense } from 'react';
import { Box, CircularProgress } from '@mui/material';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/layouts/AppShell';
import { ProtectedRoute } from '@/shared/components/PermissionGate';

import { LoginPage } from '@/features/auth/LoginPage';
import { SignupPage } from '@/features/auth/SignupPage';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';
import { AccessDeniedPage } from '@/features/auth/AccessDeniedPage';
import { SessionExpiredPage } from '@/features/auth/SessionExpiredPage';

const ProfilePage = lazy(() => import('@/features/auth/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const TemplateGalleryPage = lazy(() => import('@/features/templates/TemplateGalleryPage').then((m) => ({ default: m.TemplateGalleryPage })));
const TemplateVersionsPage = lazy(() => import('@/features/templates/TemplateVersionsPage').then((m) => ({ default: m.TemplateVersionsPage })));
const TemplateBuilderPage = lazy(() => import('@/features/templates/builder/TemplateBuilderPage').then((m) => ({ default: m.TemplateBuilderPage })));
const CreateInvoicePage = lazy(() => import('@/features/invoices/CreateInvoicePage').then((m) => ({ default: m.CreateInvoicePage })));
const EditInvoiceDraftPage = lazy(() => import('@/features/invoices/EditInvoiceDraftPage').then((m) => ({ default: m.EditInvoiceDraftPage })));
const InvoicePreviewPage = lazy(() => import('@/features/invoices/InvoicePreviewPage').then((m) => ({ default: m.InvoicePreviewPage })));
const InvoicesListPage = lazy(() => import('@/features/invoices/InvoicesListPage').then((m) => ({ default: m.InvoicesListPage })));
const CreditDebitNotesPage = lazy(() => import('@/features/invoices/CreditDebitNotesPage').then((m) => ({ default: m.CreditDebitNotesPage })));
const CustomersPage = lazy(() => import('@/features/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const ProductsPage = lazy(() => import('@/features/products/ProductsPage').then((m) => ({ default: m.ProductsPage })));
const PaymentsPage = lazy(() => import('@/features/payments/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const CompanySettingsPage = lazy(() => import('@/features/company/CompanySettingsPage').then((m) => ({ default: m.CompanySettingsPage })));
const EmployeesPage = lazy(() => import('@/features/employees/EmployeesPage').then((m) => ({ default: m.EmployeesPage })));
const RolesPermissionsPage = lazy(() => import('@/features/employees/RolesPermissionsPage').then((m) => ({ default: m.RolesPermissionsPage })));
const NotificationsPage = lazy(() => import('@/features/notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const AuditLogsPage = lazy(() => import('@/features/audit/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));

const PageFallback = (
  <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
    <CircularProgress />
  </Box>
);

export const AppRoutes: React.FC = () => (
  <Suspense fallback={PageFallback}>
    <Routes>
      {/* Public Auth Routes */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/access-denied" element={<AccessDeniedPage />} />
      <Route path="/session-expired" element={<SessionExpiredPage />} />

      {/* Protected Authenticated Shell */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/settings/profile" element={<ProfilePage />} />
          <Route path="/notifications" element={<NotificationsPage />} />

          {/* Templates */}
          <Route element={<ProtectedRoute requiredPermissions={['templates:read_published', 'templates:write']} />}>
            <Route path="/templates" element={<TemplateGalleryPage />} />
          </Route>
          <Route element={<ProtectedRoute requiredPermissions={['templates:write']} />}>
            <Route path="/templates/builder/new" element={<TemplateBuilderPage />} />
            <Route path="/templates/:id/edit" element={<TemplateBuilderPage />} />
            <Route path="/templates/:id/versions" element={<TemplateVersionsPage />} />
          </Route>

          {/* Invoices */}
          <Route element={<ProtectedRoute requiredPermissions={['invoices:write_draft']} />}>
            <Route path="/invoices/new" element={<CreateInvoicePage />} />
            <Route path="/invoices/:id/edit" element={<EditInvoiceDraftPage />} />
          </Route>
          <Route element={<ProtectedRoute requiredPermissions={['invoices:read_all', 'invoices:read_own']} />}>
            <Route path="/invoices" element={<InvoicesListPage />} />
            <Route path="/invoices/:id/preview" element={<InvoicePreviewPage />} />
          </Route>
          <Route element={<ProtectedRoute requiredPermissions={['notes:read']} />}>
            <Route path="/invoices/notes" element={<CreditDebitNotesPage />} />
          </Route>

          {/* Customers & Products */}
          <Route element={<ProtectedRoute requiredPermissions={['customers:read']} />}>
            <Route path="/customers" element={<CustomersPage />} />
          </Route>
          <Route element={<ProtectedRoute requiredPermissions={['products:read']} />}>
            <Route path="/products" element={<ProductsPage />} />
          </Route>

          {/* Payments & Reports */}
          <Route element={<ProtectedRoute requiredPermissions={['payments:read']} />}>
            <Route path="/payments" element={<PaymentsPage />} />
          </Route>
          <Route element={<ProtectedRoute requiredPermissions={['reports:financial']} />}>
            <Route path="/reports" element={<ReportsPage />} />
          </Route>

          {/* Administration */}
          <Route element={<ProtectedRoute requiredPermissions={['employees:read']} />}>
            <Route path="/admin/employees" element={<EmployeesPage />} />
          </Route>
          <Route element={<ProtectedRoute requiredPermissions={['roles:manage']} />}>
            <Route path="/admin/roles" element={<RolesPermissionsPage />} />
          </Route>
          <Route element={<ProtectedRoute requiredPermissions={['company:manage', 'settings:manage']} />}>
            <Route path="/admin/company" element={<CompanySettingsPage />} />
          </Route>
          <Route element={<ProtectedRoute requiredPermissions={['audit:read']} />}>
            <Route path="/admin/audit-logs" element={<AuditLogsPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  </Suspense>
);
