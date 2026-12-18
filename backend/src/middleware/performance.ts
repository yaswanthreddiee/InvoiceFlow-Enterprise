import type { NextFunction, Response } from 'express';
import type { AuthedRequest } from './auth.js';
import { logger } from '../shared/logger.js';
import { perfStorage } from '../shared/perfContext.js';

export function performanceMiddleware(req: AuthedRequest, res: Response, next: NextFunction): void {
  const startedAt = performance.now();
  const state = {
    requestId: req.requestId,
    startedAt,
    dbQueries: 0,
    dbDurationMs: 0,
  };

  const originalWriteHead = res.writeHead.bind(res);
  res.writeHead = ((...args: unknown[]) => {
    const totalMs = Math.max(0, performance.now() - startedAt);
    if (!res.headersSent) {
      res.setHeader('X-Response-Time', `${totalMs.toFixed(1)}ms`);
      res.setHeader(
        'Server-Timing',
        `db;dur=${state.dbDurationMs.toFixed(1)};desc="queries=${state.dbQueries}", total;dur=${totalMs.toFixed(1)}`
      );
    }
    return (originalWriteHead as (...a: unknown[]) => Response)(...args);
  }) as typeof res.writeHead;

  res.on('finish', () => {
    const durationMs = Number((performance.now() - startedAt).toFixed(1));
    const dbDurationMs = Number(state.dbDurationMs.toFixed(1));
    const path = req.originalUrl || req.url;

    if (durationMs >= 500) {
      logger.warn(
        {
          requestId: req.requestId,
          method: req.method,
          path,
          statusCode: res.statusCode,
          durationMs,
          dbQueries: state.dbQueries,
          dbDurationMs,
        },
        'Slow HTTP request detected'
      );
    } else if (process.env.NODE_ENV !== 'test' && !path.startsWith('/health/live')) {
      logger.info(
        {
          requestId: req.requestId,
          method: req.method,
          path,
          statusCode: res.statusCode,
          durationMs,
          dbQueries: state.dbQueries,
          dbDurationMs,
        },
        'HTTP request completed'
      );
    }
  });

  perfStorage.run(state, () => next());
}
