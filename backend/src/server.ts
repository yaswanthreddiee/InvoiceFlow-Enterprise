import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDb, getPrisma } from './db/prisma.js';
import { closePdfBrowser } from './modules/pdf/pdf.service.js';
import { invalidateCache } from './shared/cache.js';
import { logger } from './shared/logger.js';
import { archiveObsoleteDemoTemplates, seedDatabase } from '../prisma/seed.js';
import { seedAndamanTemplate } from './modules/templates/andamanTemplateDef.js';
import { seedAgodaTemplate } from './modules/templates/agodaTemplateDef.js';

const STARTUP_DDL_STATEMENTS = [
  `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "finalization_idempotency_key" VARCHAR(120)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "invoices_finalization_idempotency_key_key" ON "invoices"("finalization_idempotency_key")`,
  `CREATE INDEX IF NOT EXISTS "idx_templates_deleted_status_updated" ON "templates"("deleted_at", "status", "updated_at" DESC)`,
  `CREATE INDEX IF NOT EXISTS "idx_invoices_created_at_desc" ON "invoices"("created_at" DESC)`,
  `CREATE INDEX IF NOT EXISTS "idx_invoices_doc_status_date" ON "invoices"("document_status", "invoice_date")`,
  `CREATE INDEX IF NOT EXISTS "idx_invoices_template_id" ON "invoices"("template_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_payments_status_date" ON "payments"("status", "payment_date")`,
  `CREATE INDEX IF NOT EXISTS "idx_notifications_user_created_desc" ON "notifications"("user_id", "created_at" DESC)`,
];

async function bootstrap() {
  const prisma = await getPrisma();

  // Auto-seed idempotently when running embedded PGlite with an empty database
  if (env.USE_EMBEDDED_PG) {
    const roleCount = await prisma.role.count();
    if (roleCount === 0) {
      await seedDatabase(prisma);
      logger.info('Initialized embedded PostgreSQL database with seed data');
    }
  }

  // Ensure idempotency column & performance indexes exist in parallel (1 RTT) before serving requests
  await Promise.all(
    STARTUP_DDL_STATEMENTS.map((sql) =>
      prisma.$executeRawUnsafe(sql).catch(() => {})
    )
  );
  archiveObsoleteDemoTemplates(prisma)
    .then((count) => {
      if (count > 0) {
        invalidateCache('templates');
        logger.info({ archivedCount: count }, 'Archived obsolete non-Tour demo templates');
      }
    })
    .catch((err) => {
      logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'Non-blocking startup template archive skipped');
    });

  // Ensure new granular permission exists and is granted to COMPANY_ADMIN on existing databases
  Promise.all([
    prisma.permission.upsert({
      where: { code: 'invoices:delete_draft' },
      update: { module: 'Invoices', action: 'Delete Draft Invoices', description: 'Permanently delete unfinalized draft invoices' },
      create: { code: 'invoices:delete_draft', module: 'Invoices', action: 'Delete Draft Invoices', description: 'Permanently delete unfinalized draft invoices' },
    }),
    prisma.role.findUnique({ where: { code: 'COMPANY_ADMIN' }, select: { id: true } }),
  ])
    .then(async ([perm, adminRole]) => {
      if (perm && adminRole) {
        await prisma.rolePermission.createMany({
          data: [{ roleId: adminRole.id, permissionId: perm.id, allowed: true }],
          skipDuplicates: true,
        });
      }
    })
    .catch(() => {});

  // Idempotently ensure the reusable Andaman Tour template exists on existing databases
  // (strictly additive: creates ONLY if missing, never modifies existing records or Kashmir template)
  prisma.user
    .findFirst({
      where: { role: { code: { in: ['TEMPLATE_MANAGER', 'COMPANY_ADMIN'] } }, deletedAt: null },
      select: { id: true },
    })
    .then(async (tmUser) => {
      if (tmUser) {
        await seedAndamanTemplate(prisma, tmUser.id);
        await seedAgodaTemplate(prisma, tmUser.id);
        invalidateCache('templates');
      }
    })
    .catch((err) => {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'Non-blocking Andaman template registration skipped'
      );
    });

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`Backend API listening on http://localhost:${env.PORT} (Swagger: /api/docs)`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      logger.error({ port: env.PORT }, `Port ${env.PORT} is already in use by another process`);
    } else {
      logger.error({ err }, 'HTTP server error');
    }
    process.exit(1);
  });

  const shutdown = async () => {
    logger.info('Shutting down gracefully...');
    server.close();
    await closePdfBrowser();
    await closeDb();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Failed to start backend server');
  process.exit(1);
});
