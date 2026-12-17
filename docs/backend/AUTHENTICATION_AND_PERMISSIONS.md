# Authentication & Backend RBAC Enforcement

- **Password Hashing:** Node `crypto.scrypt` (`N=16384, r=8, p=1`, random 16-byte salt, `crypto.timingSafeEqual`).
- **Tokens & Sessions:** Short-lived JWT Access Token (`15m`) + rotating Refresh Token (`7d`) stored as SHA-256 hash in `user_sessions` and delivered via `HttpOnly` cookie (`/api/auth`). Logout and password reset revoke active sessions.
- **Public Self-Registration Disabled:** `POST /api/auth/register` returns `403 Forbidden`; employees are provisioned by `COMPANY_ADMIN`.
- **RBAC Middleware:** `requireAuth` + `requirePermission(code)` / `requireAnyPermission(codes)` resolve effective permissions from `role_permissions` and `user_permissions` on every API call.
- **Resource & Field Scoping:**
  - Users without `invoices:read_all` only view/edit/finalize their own `createdById` invoices.
  - `products.costPrice` is omitted from API payloads unless caller has `products:read_cost`.
