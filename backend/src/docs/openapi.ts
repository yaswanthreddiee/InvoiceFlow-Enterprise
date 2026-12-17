export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Dynamic Invoice Generator & Business Management API',
    version: '1.1.0',
    description:
      'Single-company internal REST API for dynamic invoice templates, decimal/GST calculations, concurrency-safe numbering, Playwright PDF generation, payments, reports, and RBAC.',
  },
  servers: [{ url: '/api', description: 'API Base Path' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/login': { post: { tags: ['Auth'], summary: 'Employee login with email & password' } },
    '/auth/refresh': { post: { tags: ['Auth'], summary: 'Rotate JWT access & refresh tokens' } },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke session and clear refresh cookie' } },
    '/auth/forgot-password': { post: { tags: ['Auth'], summary: 'Request password reset token' } },
    '/auth/reset-password': { post: { tags: ['Auth'], summary: 'Reset password using token' } },
    '/auth/me': { get: { tags: ['Auth'], summary: 'Get authenticated employee profile & permissions' } },
    '/employees': { get: { tags: ['Employees'], summary: 'List employees' }, post: { tags: ['Employees'], summary: 'Create/invite employee' } },
    '/roles': { get: { tags: ['RBAC'], summary: 'List roles and permission matrix' } },
    '/company': { get: { tags: ['Company'], summary: 'Get central company profile' }, put: { tags: ['Company'], summary: 'Update company & numbering settings' } },
    '/templates': { get: { tags: ['Templates'], summary: 'List templates' }, post: { tags: ['Templates'], summary: 'Create template draft' } },
    '/templates/{id}/publish': { post: { tags: ['Templates'], summary: 'Validate and publish immutable template version' } },
    '/templates/{id}/form-schema': { get: { tags: ['Dynamic Forms'], summary: 'Get compiled dynamic form schema + company autofill' } },
    '/templates/{id}/calculate': { post: { tags: ['Calculations'], summary: 'Compute authoritative Decimal + GST breakdown' } },
    '/invoices': { get: { tags: ['Invoices'], summary: 'List permitted invoices' }, post: { tags: ['Invoices'], summary: 'Create draft invoice' } },
    '/invoices/{id}/finalize': { post: { tags: ['Invoices'], summary: 'Assign unique sequence number and lock snapshot' } },
    '/invoices/{id}/pdf': { get: { tags: ['PDF'], summary: 'Generate/retrieve signed private PDF download path' } },
    '/invoices/{id}/payments': { get: { tags: ['Payments'], summary: 'List invoice payments' }, post: { tags: ['Payments'], summary: 'Record partial or full payment' } },
    '/customers': { get: { tags: ['Customers'], summary: 'List customers' }, post: { tags: ['Customers'], summary: 'Create customer' } },
    '/products': { get: { tags: ['Products'], summary: 'List products (costPrice gated by permission)' }, post: { tags: ['Products'], summary: 'Create product' } },
    '/reports/sales': { get: { tags: ['Reports'], summary: 'Sales, GST, customer, payment & overdue report bundle' } },
    '/audit-logs': { get: { tags: ['Audit'], summary: 'Query immutable audit trail' } },
  },
};
