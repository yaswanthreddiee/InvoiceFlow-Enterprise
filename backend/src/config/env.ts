import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_URL: z.string().optional().default(''),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  PUBLIC_SIGNUP_ENABLED: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  DATABASE_URL: z
    .string()
    .default('postgresql://postgres:postgres@localhost:5432/invoice_app'),
  USE_EMBEDDED_PG: z
    .string()
    .default('true')
    .transform((v) => v === 'true'),
  EMBEDDED_PG_DATA_DIR: z.string().default('./.pgdata'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('dev-only-access-secret-key-change-in-production-32'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('dev-only-refresh-secret-key-change-in-production-32'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  FIELD_ENCRYPTION_KEY: z
    .string()
    .length(64)
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  FILE_SIGNING_SECRET: z
    .string()
    .min(16)
    .default('dev-only-file-signing-secret-change-in-production'),

  // Storage (LOCAL_PRIVATE | S3 | GCS)
  STORAGE_PROVIDER: z.enum(['LOCAL_PRIVATE', 'S3', 'GCS']).default('LOCAL_PRIVATE'),
  LOCAL_STORAGE_DIR: z.string().default('./storage-private'),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  S3_BUCKET: z.string().default('invoice-app-private'),
  S3_REGION: z.string().default('ap-south-1'),
  S3_ENDPOINT: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  AWS_REGION: z.string().optional().default(''),
  AWS_ENDPOINT_URL_S3: z.string().optional().default(''),
  AWS_ACCESS_KEY_ID: z.string().optional().default(''),
  AWS_SECRET_ACCESS_KEY: z.string().optional().default(''),
  S3_FORCE_PATH_STYLE: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),

  // Email / SMTP (Mailpit in dev, external SMTP in prod)
  SMTP_ENABLED: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_SECURE: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),
  SMTP_FROM: z.string().default('no-reply@company.local'),

  // Optional WhatsApp Business API (disabled by default)
  WHATSAPP_ENABLED: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  WHATSAPP_API_URL: z.string().optional().default(''),
  WHATSAPP_ACCESS_TOKEN: z.string().optional().default(''),

  // PDF Generation
  CHROMIUM_EXECUTABLE_PATH: z.string().optional().default(''),
  PDF_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),

  // Seed Defaults (Non-production bootstrap only)
  SEED_DEFAULT_ADMIN_EMAIL: z.string().email().default('admin@apextech.in'),
  SEED_DEFAULT_PASSWORD: z.string().min(8).default('ChangeMe@123!'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const rawConfig = parsed.data;
const config = {
  ...rawConfig,
  S3_REGION: rawConfig.S3_REGION || rawConfig.AWS_REGION || 'ap-south-1',
  S3_ENDPOINT: rawConfig.S3_ENDPOINT || rawConfig.AWS_ENDPOINT_URL_S3 || '',
  S3_ACCESS_KEY_ID: rawConfig.S3_ACCESS_KEY_ID || rawConfig.AWS_ACCESS_KEY_ID || '',
  S3_SECRET_ACCESS_KEY: rawConfig.S3_SECRET_ACCESS_KEY || rawConfig.AWS_SECRET_ACCESS_KEY || '',
  SMTP_PASS: rawConfig.SMTP_PASS || rawConfig.SMTP_PASSWORD || '',
};

if (config.NODE_ENV === 'production') {
  const prodErrors: string[] = [];
  if (config.USE_EMBEDDED_PG) {
    prodErrors.push('USE_EMBEDDED_PG must be false in production (external PostgreSQL required).');
  }
  if (config.JWT_ACCESS_SECRET.includes('dev-only') || config.JWT_ACCESS_SECRET.length < 32) {
    prodErrors.push('JWT_ACCESS_SECRET must be a strong >=32 char production secret.');
  }
  if (config.JWT_REFRESH_SECRET.includes('dev-only') || config.JWT_REFRESH_SECRET.length < 32) {
    prodErrors.push('JWT_REFRESH_SECRET must be a strong >=32 char production secret.');
  }
  if (config.FILE_SIGNING_SECRET.includes('dev-only') || config.FILE_SIGNING_SECRET.length < 32) {
    prodErrors.push('FILE_SIGNING_SECRET must be a strong >=32 char production secret.');
  }
  if (config.FIELD_ENCRYPTION_KEY === '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef') {
    prodErrors.push('FIELD_ENCRYPTION_KEY must not use the example key in production.');
  }
  if (config.STORAGE_PROVIDER === 'S3' && (!config.S3_BUCKET || !config.S3_ACCESS_KEY_ID || !config.S3_SECRET_ACCESS_KEY)) {
    prodErrors.push('S3 storage requires S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY.');
  }
  if (prodErrors.length > 0) {
    console.error('Production configuration validation failed:\n - ' + prodErrors.join('\n - '));
    process.exit(1);
  }
}

export const env = config;
