# Frontend–Backend Integration Summary

## Changes Applied in `frontend/`
- **[apiClient.ts](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/services/apiClient.ts):** Added single-flight `401` refresh-token rotation interceptor (`POST /auth/refresh`) and `resolveBackendFileUrl()`.
- **[AuthContext.tsx](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/contexts/AuthContext.tsx) & [authService.ts](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/services/authService.ts):** Added session hydration on page reload via refresh cookie (`authService.refreshSession()`) and `getMe()`.
- **[templateService.ts](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/services/templateService.ts) & [TemplateBuilderPage.tsx](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/features/templates/builder/TemplateBuilderPage.tsx):** Distinguished `POST /templates` (create) from `PUT /templates/:id` (update draft) and wired `POST /templates/:id/versions/:versionId/restore`.
- **[invoiceService.ts](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/services/invoiceService.ts) & [InvoicePreviewPage.tsx](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/features/invoices/InvoicePreviewPage.tsx):** Wired server PDF generation (`GET /invoices/:id/pdf`) -> signed download URL.
- **[paymentService.ts](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/services/paymentService.ts) & [PaymentsPage.tsx](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/features/payments/PaymentsPage.tsx):** Wired server payment receipt PDF download (`GET /payments/:id/receipt`).
- **[AppShell.tsx](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/layouts/AppShell.tsx):** Replaced direct `mockDb` quick-search access with `invoiceService`, `customerService`, and `templateService`.
- **[reportService.ts](file:///c:/Users/DELL/Downloads/invoiceApp/frontend/src/services/reportService.ts):** Wired `notificationService.markAllRead()` to `POST /notifications/read-all`.

## Switching Between Mock & Full-Stack Mode
Set `VITE_USE_MOCK_API=false` and `VITE_API_BASE_URL=http://localhost:4000/api` in `frontend/.env` when running against the Express backend.
