import { Prisma } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/errors.js';
import { logger } from '../shared/logger.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = (req as Request & { requestId?: string }).requestId || 'unknown';

  if (err instanceof AppError) {
    res.status(err.status).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId,
      },
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'record';
      res.status(409).json({
        success: false,
        error: {
          code: 'CONFLICT',
          message: `Duplicate value for ${target}`,
          requestId,
        },
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Requested record was not found',
          requestId,
        },
      });
      return;
    }
    if (err.code === 'P2003' || err.code === 'P2023') {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid record reference or identifier format',
          requestId,
        },
      });
      return;
    }
    if (err.code === 'P1001' || err.code === 'P1002' || err.code === 'P1017') {
      res.status(503).json({
        success: false,
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database connection temporarily unavailable. Please retry.',
          requestId,
        },
      });
      return;
    }
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid query or payload format',
        requestId,
      },
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    logger.error({ err, requestId, path: req.path }, 'Database initialization error');
    res.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Unable to reach database server. Please verify connection and retry.',
        requestId,
      },
    });
    return;
  }

  logger.error({ err, requestId, path: req.path }, 'Unhandled server error');
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred',
      requestId,
    },
  });
}
