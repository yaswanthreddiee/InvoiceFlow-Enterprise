import { Router } from 'express';
import { requireAuth, requirePermission, type AuthedRequest } from '../../middleware/auth.js';
import { auditService } from './audit.service.js';

export const auditRouter = Router();

auditRouter.get(
  '/',
  requireAuth,
  requirePermission('audit:read'),
  async (req: AuthedRequest, res, next) => {
    try {
      const result = await auditService.list({
        entityType: req.query.entityType as string | undefined,
        action: req.query.action as string | undefined,
        actorUserId: req.query.actorUserId as string | undefined,
        search: req.query.search as string | undefined,
        from: req.query.from as string | undefined,
        to: req.query.to as string | undefined,
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 100,
      });
      res.json({
        success: true,
        data: result.items,
        meta: { total: result.total, page: result.page, pageSize: result.pageSize, requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  }
);
