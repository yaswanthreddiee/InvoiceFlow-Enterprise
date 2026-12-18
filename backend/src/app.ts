import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { getPrisma } from './db/prisma.js';
import { openApiSpec } from './docs/openapi.js';
import { requestContextMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { performanceMiddleware } from './middleware/performance.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { emailService, whatsappService } from './modules/notifications/email.service.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { companyRouter } from './modules/company/company.routes.js';
import { customerRouter } from './modules/customers/customer.routes.js';
import { employeeRouter } from './modules/employees/employee.routes.js';
import { fileRouter } from './modules/files/file.routes.js';
import { invoiceRouter } from './modules/invoices/invoice.routes.js';
import { notificationRouter } from './modules/notifications/notification.routes.js';
import { paymentRouter } from './modules/payments/payment.routes.js';
import { productRouter } from './modules/products/product.routes.js';
import { reportRouter } from './modules/reports/report.routes.js';
import { roleRouter } from './modules/roles/role.routes.js';
import { templateRouter } from './modules/templates/template.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const vercelOrigins = [
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '',
  ].filter(Boolean);

  const allowedOrigins = Array.from(
    new Set(
      [...env.CORS_ORIGIN.split(','), env.FRONTEND_URL, ...vercelOrigins]
        .map((o) => o.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    )
  );

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        if (
          env.NODE_ENV !== 'production' &&
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
    })
  );
  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());
  app.use(requestContextMiddleware);
  app.use(performanceMiddleware);
  app.use('/api', apiRateLimiter);

  // Health Endpoints
  app.get('/health/live', (_req, res) => {
    res.json({ status: 'ok', service: 'invoice-app-backend' });
  });

  app.get('/health/ready', async (_req, res, next) => {
    try {
      const prisma = await getPrisma();
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ready',
        database: env.USE_EMBEDDED_PG ? 'embedded-pg' : 'external-postgres',
        storageProvider: env.STORAGE_PROVIDER,
        smtpConfigured: emailService.isConfigured(),
        whatsappEnabled: whatsappService.isEnabled(),
      });
    } catch (err) {
      next(err);
    }
  });

  // OpenAPI / Swagger Docs
  app.get('/api/docs.json', (_req, res) => res.json(openApiSpec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Domain Module Routers
  app.use('/api/auth', authRouter);
  app.use('/api/employees', employeeRouter);
  app.use('/api/roles', roleRouter);
  app.use('/api/company', companyRouter);
  app.use('/api/templates', templateRouter);
  app.use('/api/customers', customerRouter);
  app.use('/api/products', productRouter);
  app.use('/api/invoices', invoiceRouter);
  app.use('/api', paymentRouter);
  app.use('/api', reportRouter);
  app.use('/api/notifications', notificationRouter);
  app.use('/api/audit-logs', auditRouter);
  app.use('/api/files', fileRouter);

  app.use(errorHandler);
  return app;
}
