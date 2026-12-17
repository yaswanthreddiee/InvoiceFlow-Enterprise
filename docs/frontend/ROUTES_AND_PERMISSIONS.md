# Frontend Routes & Role Permissions Map

| Route | Screen | Required Permission(s) | Admin | Template Mgr | Accounts Mgr | Employee |
|---|---|---|:---:|:---:|:---:|:---:|
| `/login` | Sign In (+ Dev Mock Role Switcher) | Public | Yes | Yes | Yes | Yes |
| `/forgot-password` | Forgot Password | Public | Yes | Yes | Yes | Yes |
| `/reset-password` | Reset Password | Public | Yes | Yes | Yes | Yes |
| `/access-denied` | 403 Access Denied | Public | Yes | Yes | Yes | Yes |
| `/session-expired` | Session Expired | Public | Yes | Yes | Yes | Yes |
| `/dashboard` | Role-Adaptive Dashboard | Authenticated | Yes | Yes | Yes | Yes |
| `/settings/profile` | Profile, Password & Preferences | Authenticated | Yes | Yes | Yes | Yes |
| `/notifications` | Notification Center & Channel Prefs | Authenticated | Yes | Yes | Yes | Yes |
| `/templates` | Invoice Template Gallery | `templates:read_published` OR `templates:write` | Yes | Yes | Yes | Yes |
| `/templates/builder/new` | Create Dynamic Template | `templates:write` | Yes | Yes | — | — |
| `/templates/:id/edit` | Edit Dynamic Template | `templates:write` | Yes | Yes | — | — |
| `/templates/:id/versions` | Template Version History | `templates:write` | Yes | Yes | — | — |
| `/invoices/new` | Select Template & Dynamic Form | `invoices:write_draft` | Yes | — | Yes | Yes |
| `/invoices/:id/edit` | Resume Draft Invoice | `invoices:write_draft` | Yes | — | Yes | Own Drafts |
| `/invoices` | Invoice List & Activity History | `invoices:read_all` OR `invoices:read_own` | All | — | All | Permitted |
| `/invoices/:id/preview` | Invoice Preview & PDF Actions | `invoices:read_all` OR `invoices:read_own` | All | — | All | Permitted |
| `/invoices/notes` | Credit & Debit Notes | `notes:read` | Yes | — | Yes | — |
| `/customers` | Customers & Invoice Ledger | `customers:read` | Yes | — | Yes | Yes |
| `/products` | Products & Services (`costPrice` gated by `products:read_cost`) | `products:read` | Yes | Read (No Cost) | Yes | Read (No Cost) |
| `/payments` | Payment Dashboard & Receipts | `payments:read` | Yes | — | Yes | — |
| `/reports` | Reports & Analytics + Exports | `reports:financial` | Yes | — | Yes | — |
| `/admin/employees` | Employee Management | `employees:read` | Yes | — | — | — |
| `/admin/roles` | Role & Permission Matrix | `roles:manage` | Yes | — | — | — |
| `/admin/company` | Company Profile, Numbering & Settings | `company:manage` OR `settings:manage` | Yes | — | — | — |
| `/admin/audit-logs` | Immutable Audit Logs | `audit:read` | Yes | — | Yes | — |
