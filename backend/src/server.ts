import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDb, getPrisma } from './db/prisma.js';
import { closePdfBrowser } from './modules/pdf/pdf.service.js';
import { logger } from './shared/logger.js';
import { seedDatabase } from '../prisma/seed.js';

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
