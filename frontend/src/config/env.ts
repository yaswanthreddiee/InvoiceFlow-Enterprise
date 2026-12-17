export const env = {
  appName: import.meta.env.VITE_APP_NAME || 'InvoiceFlow Enterprise',
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api',
  useMockApi: import.meta.env.VITE_USE_MOCK_API !== 'false',
  googleOAuthEnabled: import.meta.env.VITE_GOOGLE_OAUTH_ENABLED === 'true',
  publicSignupEnabled: import.meta.env.VITE_PUBLIC_SIGNUP_ENABLED === 'true',
} as const;
