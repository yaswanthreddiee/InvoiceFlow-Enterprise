import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission, type AuthedRequest } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { roleService } from './role.service.js';

export const roleRouter = Router();

const updatePermsSchema = z.object({
  permissions: z.array(z.string()),
});

roleRouter.get('/', requireAuth, requirePermission('roles:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const data = await roleService.listRoles();
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

roleRouter.put('/:id/permissions', requireAuth, requirePermission('roles:manage'), validateBody(updatePermsSchema), async (req: AuthedRequest, res, next) => {
  try {
    const data = await roleService.updateRolePermissions(String(req.params.id), req.body.permissions, req.user!.id);
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
