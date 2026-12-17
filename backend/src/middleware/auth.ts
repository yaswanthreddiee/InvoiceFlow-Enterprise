import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getPrisma } from '../db/prisma.js';
import { ForbiddenError, UnauthorizedError } from '../shared/errors.js';

export interface AuthUserContext {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  permissions: string[];
}

export interface AuthedRequest extends Request {
  requestId?: string;
  user?: AuthUserContext;
}

export function requestContextMiddleware(req: AuthedRequest, res: Response, next: NextFunction): void {
  const id = (req.headers['x-request-id'] as string) || `req_${crypto.randomUUID().slice(0, 8)}`;
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}

export async function resolveEffectivePermissions(
  userId: string,
  roleId: string
): Promise<string[]> {
  const prisma = await getPrisma();
  const [rolePerms, userOverrides] = await Promise.all([
    prisma.rolePermission.findMany({
      where: { roleId, allowed: true },
      include: { permission: true },
    }),
    prisma.userPermission.findMany({
      where: { userId },
      include: { permission: true },
    }),
  ]);

  const effective = new Set<string>(rolePerms.map((rp) => rp.permission.code));
  for (const ov of userOverrides) {
    if (ov.allowed) effective.add(ov.permission.code);
    else effective.delete(ov.permission.code);
  }
  return Array.from(effective);
}

export async function requireAuth(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : (req.cookies?.accessToken as string | undefined);

    if (!token) {
      next(new UnauthorizedError('Authentication token missing'));
      return;
    }

    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as { sub: string; sid?: string };
    const prisma = await getPrisma();

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: { role: true },
    });

    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      next(new UnauthorizedError('Account is inactive or unavailable'));
      return;
    }

    if (decoded.sid) {
      const session = await prisma.userSession.findUnique({ where: { id: decoded.sid } });
      if (!session || session.revokedAt || session.expiresAt < new Date()) {
        next(new UnauthorizedError('Session has been revoked or expired'));
        return;
      }
    }

    const permissions = await resolveEffectivePermissions(user.id, user.roleId);
    req.user = {
      id: user.id,
      employeeId: user.employeeId,
      name: user.name,
      email: user.email,
      roleId: user.roleId,
      roleCode: user.role.code,
      roleName: user.role.name,
      permissions,
    };

    next();
  } catch {
    next(new UnauthorizedError('Invalid or expired authentication token'));
  }
}

export function requirePermission(permission: string) {
  return (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!req.user.permissions.includes(permission)) {
      next(new ForbiddenError(`Missing required permission: ${permission}`));
      return;
    }
    next();
  };
}

export function requireAnyPermission(permissions: string[]) {
  return (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (
      permissions.length > 0 &&
      !permissions.some((p) => req.user!.permissions.includes(p))
    ) {
      next(new ForbiddenError(`Missing required permissions: ${permissions.join(', ')}`));
      return;
    }
    next();
  };
}
