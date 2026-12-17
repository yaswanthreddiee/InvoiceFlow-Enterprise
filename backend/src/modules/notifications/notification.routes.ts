import { Router } from 'express';
import { requireAuth, type AuthedRequest } from '../../middleware/auth.js';
import { notificationService } from './notification.service.js';

export const notificationRouter = Router();

notificationRouter.get('/', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const data = await notificationService.listForUser(req.user!.id);
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

notificationRouter.patch('/:id/read', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    await notificationService.markRead(String(req.params.id), req.user!.id);
    res.json({ success: true, data: { updated: true }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

notificationRouter.post('/read-all', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    await notificationService.markAllRead(req.user!.id);
    res.json({ success: true, data: { updated: true }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
