# Backend REST API Documentation

- **Interactive Swagger UI:** `GET http://localhost:4000/api/docs`
- **OpenAPI JSON:** `GET http://localhost:4000/api/docs.json`
- **Health Checks:** `GET /health/live`, `GET /health/ready`

## Endpoint Groups
- **Auth (`/api/auth`):** `POST /login`, `POST /refresh`, `POST /logout`, `POST /forgot-password`, `POST /reset-password`, `POST /change-password`, `GET /me`, `PUT /me`, `POST /register` (blocked `403` when `PUBLIC_SIGNUP_ENABLED=false`)
- **Employees & Roles:** `GET/POST/PUT/DELETE /api/employees`, `POST /api/employees/:id/reset-password`, `GET /api/roles`, `PUT /api/roles/:id/permissions`
- **Company:** `GET/PUT /api/company`
- **Templates & Dynamic Forms:** `GET /api/templates/categories`, `GET/POST /api/templates`, `GET/PUT/DELETE /api/templates/:id`, `POST /api/templates/:id/duplicate`, `POST /api/templates/:id/publish`, `GET /api/templates/:id/versions`, `POST /api/templates/:id/versions/:versionId/restore`, `GET /api/templates/:id/form-schema`, `POST /api/templates/:id/validate`, `POST /api/templates/:id/calculate`
- **Customers & Products:** `GET/POST/PUT /api/customers`, `GET /api/customers/:id`, `GET/POST/PUT /api/products`
- **Invoices, Notes & PDF:** `GET/POST /api/invoices`, `GET/PUT /api/invoices/:id`, `POST /api/invoices/:id/finalize`, `POST /api/invoices/:id/cancel`, `POST /api/invoices/:id/duplicate`, `GET /api/invoices/:id/pdf`, `GET /api/invoices/credit-debit-notes`, `POST /api/invoices/:id/credit-notes`, `POST /api/invoices/:id/debit-notes`
- **Payments & Receipts:** `GET /api/payments`, `GET/POST /api/invoices/:id/payments`, `POST /api/payments/:id/reverse`, `GET /api/payments/:id/receipt`
- **Reports & Dashboard:** `GET /api/dashboard/metrics`, `GET /api/reports/sales`, `/gst`, `/payments`, `/outstanding`, `/invoices`
- **Notifications, Audit & Files:** `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`, `GET /api/audit-logs`, `POST /api/files/upload`, `GET /api/files/:id/download?token=...`
