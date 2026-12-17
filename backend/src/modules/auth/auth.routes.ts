import { Router, type Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { requireAuth, type AuthedRequest } from '../../middleware/auth.js';
import { authRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { ForbiddenError, ValidationError } from '../../shared/errors.js';
import { authService, formatUserProfile } from './auth.service.js';

export const authRouter = Router();

const REFRESH_COOKIE = 'refreshToken';

function getRefreshCookieOptions() {
  const isProd = env.NODE_ENV === 'production';
  const sameSiteMode = process.env.COOKIE_SAME_SITE === 'none' ? 'none' : 'lax';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: sameSiteMode as 'none' | 'lax',
    path: '/api/auth',
  };
}

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    ...getRefreshCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(150),
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  mobileNumber: z.string().trim().max(20).optional(),
  department: z.string().trim().max(100).optional(),
  designation: z.string().trim().max(100).optional(),
});

const forgotSchema = z.object({ email: z.string().email() });
const resetSchema = z.object({
  token: z.string().min(8),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});
const changePwdSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});
const updateMeSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  mobileNumber: z.string().max(20).optional(),
  preferences: z.record(z.unknown()).optional(),
});

authRouter.get('/config', (req: AuthedRequest, res) => {
  res.json({
    success: true,
    data: { publicSignupEnabled: env.PUBLIC_SIGNUP_ENABLED },
    meta: { requestId: req.requestId },
  });
});

// Self-registration is gated by PUBLIC_SIGNUP_ENABLED and strictly provisions EMPLOYEE role only
authRouter.post('/register', authRateLimiter, async (req: AuthedRequest, res, next) => {
  try {
    if (!env.PUBLIC_SIGNUP_ENABLED) {
      next(new ForbiddenError('Public self-registration is disabled. Contact your Company Administrator.'));
      return;
    }
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      next(new ValidationError(details[0]?.message || 'Validation failed', details));
      return;
    }
    const result = await authService.register(parsed.data, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    setRefreshCookie(res, result.refreshToken);
    res.status(201).json({
      success: true,
      data: { accessToken: result.accessToken, user: result.user },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authRateLimiter, validateBody(loginSchema), async (req: AuthedRequest, res, next) => {
  try {
    const result = await authService.login(req.body.email, req.body.password, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    setRefreshCookie(res, result.refreshToken);
    res.json({
      success: true,
      data: { accessToken: result.accessToken, user: result.user },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req: AuthedRequest, res, next) => {
  try {
    const cookieToken = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    const bodyToken = (req.body as { refreshToken?: string } | undefined)?.refreshToken;
    const result = await authService.refresh(cookieToken || bodyToken || '', {
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    setRefreshCookie(res, result.refreshToken);
    res.json({
      success: true,
      data: { accessToken: result.accessToken, user: result.user },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    await authService.logout(req.user!.id, req.cookies?.[REFRESH_COOKIE] as string | undefined);
    res.clearCookie(REFRESH_COOKIE, getRefreshCookieOptions());
    res.json({ success: true, data: { loggedOut: true }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/forgot-password', authRateLimiter, validateBody(forgotSchema), async (req: AuthedRequest, res, next) => {
  try {
    const data = await authService.forgotPassword(req.body.email);
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', authRateLimiter, validateBody(resetSchema), async (req: AuthedRequest, res, next) => {
  try {
    const data = await authService.resetPassword(req.body.token, req.body.newPassword);
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/change-password', requireAuth, validateBody(changePwdSchema), async (req: AuthedRequest, res, next) => {
  try {
    await authService.changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword);
    res.json({ success: true, data: { changed: true }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const user = await formatUserProfile(req.user!.id);
    res.json({ success: true, data: user, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

authRouter.put('/me', requireAuth, validateBody(updateMeSchema), async (req: AuthedRequest, res, next) => {
  try {
    const user = await authService.updateMe(req.user!.id, req.body);
    res.json({ success: true, data: user, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
