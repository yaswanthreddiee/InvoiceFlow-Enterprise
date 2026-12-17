import { Prisma } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { getPrisma } from '../../db/prisma.js';
import { resolveEffectivePermissions } from '../../middleware/auth.js';
import {
  hashPassword,
  randomTokenHex,
  sha256Hex,
  verifyPassword,
} from '../../shared/crypto.js';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';

function signAccessToken(userId: string, sessionId: string): string {
  return jwt.sign({ sub: userId, sid: sessionId }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
  });
}

function signRefreshToken(userId: string, sessionId: string, rawToken: string): string {
  return jwt.sign({ sub: userId, sid: sessionId, rtok: rawToken }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_TTL as jwt.SignOptions['expiresIn'],
  });
}

async function issueSessionForUser(
  userId: string,
  ctx: { ip?: string; userAgent?: string }
) {
  const prisma = await getPrisma();
  const rawRefreshSecret = randomTokenHex(32);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const session = await prisma.userSession.create({
    data: {
      userId,
      tokenHash: sha256Hex(rawRefreshSecret),
      ipAddress: ctx.ip ?? null,
      userAgent: ctx.userAgent ?? null,
      expiresAt,
    },
  });

  await prisma.user.update({
    where: { id: userId },
    data: { lastLoginAt: new Date() },
  });

  const accessToken = signAccessToken(userId, session.id);
  const refreshToken = signRefreshToken(userId, session.id, rawRefreshSecret);
  const profile = await formatUserProfile(userId);
  return { accessToken, refreshToken, user: profile };
}

export async function formatUserProfile(userId: string) {
  const prisma = await getPrisma();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { role: true },
  });
  const permissions = await resolveEffectivePermissions(user.id, user.roleId);
  return {
    id: user.id,
    employeeId: user.employeeId,
    name: user.name,
    email: user.email,
    mobileNumber: user.mobileNumber || '',
    department: user.department || '',
    designation: user.designation || '',
    roleId: user.roleId,
    roleCode: user.role.code,
    roleName: user.role.name,
    status: user.status,
    emailVerified: user.emailVerified,
    permissions,
    preferences: user.preferences,
    lastLoginAt: user.lastLoginAt?.toISOString(),
    createdAt: user.createdAt.toISOString(),
  };
}

export const authService = {
  async login(
    email: string,
    password: string,
    ctx: { ip?: string; userAgent?: string }
  ) {
    const prisma = await getPrisma();
    const normalizedEmail = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { role: true },
    });

    if (!user || user.deletedAt || !user.passwordHash) {
      await auditService.record({
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        summary: `Failed login attempt for ${normalizedEmail}`,
        ipAddress: ctx.ip,
        userAgent: ctx.userAgent,
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      await auditService.record({
        actorUserId: user.id,
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        entityId: user.id,
        summary: `Invalid password attempt for ${normalizedEmail}`,
        ipAddress: ctx.ip,
        userAgent: ctx.userAgent,
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenError('Account is inactive or pending activation. Contact Company Administrator.');
    }

    await auditService.record({
      actorUserId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'USER',
      entityId: user.id,
      summary: `User ${user.email} signed in`,
      ipAddress: ctx.ip,
      userAgent: ctx.userAgent,
    });

    return issueSessionForUser(user.id, ctx);
  },

  async register(
    input: {
      name: string;
      email: string;
      password: string;
      mobileNumber?: string;
      department?: string;
      designation?: string;
    },
    ctx: { ip?: string; userAgent?: string }
  ) {
    const prisma = await getPrisma();
    const normalizedEmail = input.email.trim().toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const employeeRole = await prisma.role.findUnique({ where: { code: 'EMPLOYEE' } });
    if (!employeeRole) {
      throw new NotFoundError('Default Employee role is not configured');
    }

    const totalUsers = await prisma.user.count();
    let candidateSeq = totalUsers + 1;
    let employeeId = `EMP-${String(candidateSeq).padStart(4, '0')}`;
    while (await prisma.user.findUnique({ where: { employeeId }, select: { id: true } })) {
      candidateSeq += 1;
      employeeId = `EMP-${String(candidateSeq).padStart(4, '0')}`;
    }

    const passwordHash = await hashPassword(input.password);
    const created = await prisma.user.create({
      data: {
        employeeId,
        name: input.name.trim(),
        email: normalizedEmail,
        mobileNumber: input.mobileNumber?.trim() || null,
        department: input.department?.trim() || 'Operations',
        designation: input.designation?.trim() || 'Invoice Operator',
        roleId: employeeRole.id,
        status: 'ACTIVE',
        emailVerified: false,
        passwordHash,
        preferences: {
          themeMode: 'light',
          accentColor: '#155EEF',
          language: 'en',
          timezone: 'Asia/Kolkata',
          notifications: { inApp: true, email: true, sms: false, whatsapp: false },
        },
      },
    });

    await auditService.record({
      actorUserId: created.id,
      action: 'USER_REGISTERED',
      entityType: 'USER',
      entityId: created.id,
      summary: `Self-registered Employee account ${created.email} (${employeeId})`,
      ipAddress: ctx.ip,
      userAgent: ctx.userAgent,
    });

    return issueSessionForUser(created.id, ctx);
  },

  async refresh(refreshTokenJwt: string, ctx: { ip?: string; userAgent?: string }) {
    if (!refreshTokenJwt) throw new UnauthorizedError('Refresh token missing');
    let decoded: { sub: string; sid: string; rtok: string };
    try {
      decoded = jwt.verify(refreshTokenJwt, env.JWT_REFRESH_SECRET) as {
        sub: string;
        sid: string;
        rtok: string;
      };
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    const prisma = await getPrisma();
    const session = await prisma.userSession.findUnique({ where: { id: decoded.sid } });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt < new Date() ||
      session.tokenHash !== sha256Hex(decoded.rtok)
    ) {
      throw new UnauthorizedError('Session revoked or expired');
    }

    const user = await prisma.user.findUnique({ where: { id: decoded.sub } });
    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      throw new UnauthorizedError('User account unavailable');
    }

    // Rotate refresh token on existing session
    const nextRawSecret = randomTokenHex(32);
    const nextExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await prisma.userSession.update({
      where: { id: session.id },
      data: {
        tokenHash: sha256Hex(nextRawSecret),
        expiresAt: nextExpires,
        ipAddress: ctx.ip ?? session.ipAddress,
        userAgent: ctx.userAgent ?? session.userAgent,
      },
    });

    const accessToken = signAccessToken(user.id, session.id);
    const refreshToken = signRefreshToken(user.id, session.id, nextRawSecret);
    const profile = await formatUserProfile(user.id);
    return { accessToken, refreshToken, user: profile };
  },

  async logout(userId: string, refreshTokenJwt?: string): Promise<void> {
    const prisma = await getPrisma();
    if (refreshTokenJwt) {
      try {
        const decoded = jwt.verify(refreshTokenJwt, env.JWT_REFRESH_SECRET) as { sid?: string };
        if (decoded.sid) {
          await prisma.userSession.updateMany({
            where: { id: decoded.sid, userId },
            data: { revokedAt: new Date() },
          });
          return;
        }
      } catch {
        // Fallback below
      }
    }
    await prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async forgotPassword(email: string): Promise<{ message: string; resetTokenForDev?: string }> {
    const prisma = await getPrisma();
    const normalized = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email: normalized } });

    let devToken: string | undefined;
    if (user && !user.deletedAt && user.status === 'ACTIVE') {
      const rawToken = randomTokenHex(24);
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256Hex(rawToken),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      });
      await auditService.record({
        actorUserId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'USER',
        entityId: user.id,
        summary: `Password reset token generated for ${user.email}`,
      });
      if (env.NODE_ENV === 'test' || env.NODE_ENV === 'development') {
        devToken = rawToken;
      }
    }

    return {
      message: `If ${normalized} is registered as an active employee, password reset instructions have been queued.`,
      ...(devToken ? { resetTokenForDev: devToken } : {}),
    };
  },

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const prisma = await getPrisma();
    const tokenHash = sha256Hex(token.trim());
    const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new ValidationError('Invalid or expired password reset token');
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      prisma.userSession.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    await auditService.record({
      actorUserId: record.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'USER',
      entityId: record.userId,
      summary: 'Completed password reset and revoked active sessions',
    });

    return { message: 'Password updated successfully. You may now sign in.' };
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const prisma = await getPrisma();
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.passwordHash) throw new UnauthorizedError();

    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) throw new ValidationError('Current password is incorrect');

    const passwordHash = await hashPassword(newPassword);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    await auditService.record({
      actorUserId: userId,
      action: 'PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: userId,
      summary: 'Employee changed account password',
    });
  },

  async updateMe(
    userId: string,
    patch: { name?: string; mobileNumber?: string; preferences?: Record<string, unknown> }
  ) {
    const prisma = await getPrisma();
    const existing = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const mergedPrefs =
      patch.preferences && typeof existing.preferences === 'object'
        ? { ...(existing.preferences as Record<string, unknown>), ...patch.preferences }
        : existing.preferences;

    await prisma.user.update({
      where: { id: userId },
      data: {
        ...(patch.name ? { name: patch.name } : {}),
        ...(patch.mobileNumber !== undefined ? { mobileNumber: patch.mobileNumber } : {}),
        preferences: mergedPrefs as Prisma.InputJsonValue,
      },
    });
    return formatUserProfile(userId);
  },
};
