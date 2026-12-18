import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PrismaClient } from '@prisma/client';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { env } from '../config/env.js';
import { clearAllCaches } from '../shared/cache.js';
import { logger } from '../shared/logger.js';
import { recordDbQueryTiming } from '../shared/perfContext.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let prismaInstance: PrismaClient | null = null;
let pgliteInstance: PGlite | null = null;
let connectingPromise: Promise<PrismaClient> | null = null;

function isTransientConnectionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { errorCode?: string; code?: string })?.errorCode ?? (err as { code?: string })?.code ?? '';
  return (
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1017' ||
    /Can't reach database server|Server has closed the connection|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|Connection terminated/i.test(msg)
  );
}

function withExternalReconnectRetry(basePrisma: PrismaClient, withRetry = true): PrismaClient {
  return basePrisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const startedAt = performance.now();
          const maxAttempts = withRetry ? 3 : 1;
          try {
            for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
              try {
                return await query(args);
              } catch (err) {
                if (!withRetry || !isTransientConnectionError(err) || attempt === maxAttempts) {
                  throw err;
                }
                await new Promise((resolve) => setTimeout(resolve, attempt * 400));
              }
            }
            return query(args);
          } finally {
            const elapsedMs = performance.now() - startedAt;
            recordDbQueryTiming(elapsedMs);
            if (elapsedMs >= 150 && process.env.NODE_ENV !== 'test') {
              logger.warn(
                { model, operation, durationMs: Number(elapsedMs.toFixed(1)) },
                'Slow database query detected'
              );
            }
          }
        },
      },
    },
  }) as unknown as PrismaClient;
}

function buildPooledDatabaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connect_timeout')) {
      parsed.searchParams.set('connect_timeout', '10');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '15');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

async function resolveNeonPublicDnsFallbackUrl(rawUrl: string): Promise<string | null> {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.endsWith('.neon.tech')) return null;

    const resolver = new dns.Resolver();
    resolver.setServers(['8.8.8.8', '1.1.1.1']);
    const ips = await new Promise<string[]>((resolve, reject) => {
      resolver.resolve4(parsed.hostname, (err, addresses) => {
        if (err || !addresses?.length) reject(err || new Error('No A records'));
        else resolve(addresses);
      });
    });

    const endpointId = parsed.hostname.split('.')[0].replace(/-pooler$/, '');
    parsed.hostname = ips[0];
    if (!parsed.searchParams.has('options')) {
      parsed.searchParams.set('options', `endpoint=${endpointId}`);
    }
    if (!parsed.searchParams.has('sslmode') || parsed.searchParams.get('sslmode') === 'verify-full') {
      parsed.searchParams.set('sslmode', 'require');
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function createDbClient(options?: {
  inMemory?: boolean;
  dataDir?: string;
}): Promise<{ prisma: PrismaClient; pglite: PGlite | null }> {
  const useEmbedded = options?.inMemory ?? env.USE_EMBEDDED_PG;

  if (!useEmbedded) {
    const maxAttempts = 5;
    let lastError: unknown;
    let overrideUrl: string | null = buildPooledDatabaseUrl(env.DATABASE_URL);
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const prisma = new PrismaClient({ datasources: { db: { url: overrideUrl } } });
      try {
        await prisma.$connect();
        return { prisma: withExternalReconnectRetry(prisma, true), pglite: null };
      } catch (err) {
        lastError = err;
        await prisma.$disconnect().catch(() => {});
        if (!isTransientConnectionError(err) || attempt === maxAttempts) {
          throw err;
        }
        if (attempt === 1) {
          const fallback = await resolveNeonPublicDnsFallbackUrl(env.DATABASE_URL);
          if (fallback) {
            overrideUrl = buildPooledDatabaseUrl(fallback);
            logger.warn(
              { attempt },
              'System DNS could not reach Neon hostname; retrying via public DNS (8.8.8.8 / 1.1.1.1) with endpoint SNI fallback...'
            );
            continue;
          }
        }
        const delayMs = attempt * 1500;
        logger.warn(
          { attempt, maxAttempts, delayMs, err: err instanceof Error ? err.message : String(err) },
          'Database unreachable on startup (retrying external PostgreSQL connection)...'
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    throw lastError;
  }

  const targetDir = options?.inMemory
    ? 'memory://'
    : path.resolve(process.cwd(), options?.dataDir || env.EMBEDDED_PG_DATA_DIR);

  if (targetDir !== 'memory://') {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const pg = new PGlite(targetDir === 'memory://' ? undefined : targetDir);
  await pg.waitReady;

  // Apply PostgreSQL DDL migrations idempotently (supports both tsx src/ and compiled dist/)
  const compiledMigDir = path.resolve(__dirname, 'migrations');
  const sourceMigDir = path.resolve(process.cwd(), 'src', 'db', 'migrations');
  const migDir = fs.existsSync(compiledMigDir) ? compiledMigDir : sourceMigDir;
  const sqlFiles = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of sqlFiles) {
    const ddl = fs.readFileSync(path.join(migDir, file), 'utf8');
    await pg.exec(ddl);
  }

  const pgliteAdapter = new PrismaPGlite(pg);
  const adapterFactory = {
    provider: 'postgres' as const,
    adapterName: 'pglite-prisma-adapter',
    connect: async () => ({
      provider: 'postgres' as const,
      adapterName: 'pglite-prisma-adapter',
      queryRaw: pgliteAdapter.queryRaw.bind(pgliteAdapter),
      executeRaw: pgliteAdapter.executeRaw.bind(pgliteAdapter),
      executeScript: async (script: string) => {
        await pg.exec(script);
      },
      getConnectionInfo: () => ({
        ...pgliteAdapter.getConnectionInfo(),
        supportsRelationJoins: true,
      }),
      startTransaction: async () => {
        const txCtx = await pgliteAdapter.transactionContext();
        return txCtx.startTransaction();
      },
      dispose: async () => {},
    }),
  };

  const prisma = new PrismaClient({ adapter: adapterFactory } as never);
  await prisma.$connect();

  logger.info({ targetDir }, 'Connected to embedded PostgreSQL (PGlite) via Prisma adapter');
  return { prisma: withExternalReconnectRetry(prisma, false), pglite: pg };
}

export async function getPrisma(): Promise<PrismaClient> {
  if (prismaInstance) return prismaInstance;
  if (!connectingPromise) {
    connectingPromise = createDbClient()
      .then((created) => {
        prismaInstance = created.prisma;
        pgliteInstance = created.pglite;
        return prismaInstance;
      })
      .finally(() => {
        connectingPromise = null;
      });
  }
  return connectingPromise;
}

export async function initInMemoryTestDb(): Promise<PrismaClient> {
  clearAllCaches();
  await closeDb();
  const created = await createDbClient({ inMemory: true });
  prismaInstance = created.prisma;
  pgliteInstance = created.pglite;
  return prismaInstance;
}

export async function closeDb(): Promise<void> {
  clearAllCaches();
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
}
