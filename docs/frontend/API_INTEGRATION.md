# Frontend API Integration Guide

## 1. Environment Switching
Controlled via `frontend/.env` (see `frontend/.env.example`):
- `VITE_USE_MOCK_API=true`: Uses `src/services/mockDb.ts` (`localStorage` key `invoiceflow_mock_db_v1`) so all CRUD, template publishing, invoice numbering, and payments work interactively offline.
- `VITE_USE_MOCK_API=false`: Routes all service calls through `httpClient` (`Axios` instance in `src/services/apiClient.ts`) targeting `VITE_API_BASE_URL` (e.g., `http://localhost:4000/api`) with `withCredentials: true` and Bearer access token injection.

## 2. Service Modules & Backend Endpoint Mapping

| Service File | Target Backend Endpoints (Master Prompt 3) |
|---|---|
| `authService.ts` | `POST /auth/login`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `PUT /auth/me`, `POST /auth/change-password` |
| `companyService.ts` | `GET/PUT /company`, `GET /dashboard/metrics` |
| `employeeService.ts` | `GET/POST/PUT /employees`, `GET /roles`, `PUT /roles/:id/permissions` |
| `templateService.ts` | `GET/POST/PUT/DELETE /templates`, `POST /templates/:id/duplicate`, `/publish` |
| `invoiceService.ts` | `GET/POST/PUT /invoices`, `POST /invoices/:id/finalize`, `/cancel`, `/duplicate`, `/credit-notes`, `/debit-notes` |
| `customerService.ts` | `GET/POST/PUT /customers` |
| `productService.ts` | `GET/POST/PUT /products` |
| `paymentService.ts` | `GET /payments`, `POST /invoices/:id/payments` |
| `reportService.ts` | `GET /reports/sales`, `GET/PATCH /notifications`, `GET /audit-logs` |

## 3. Error Normalization
All HTTP failures are transformed in `apiClient.ts` into `ApiError(message, status, code, details)`, allowing forms and toast handlers to surface field-level `422` errors and permission `403` errors uniformly.
