import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission, type AuthedRequest } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { employeeService } from './employee.service.js';

export const employeeRouter = Router();

const createSchema = z.object({
  employeeId: z.string().min(2).max(50),
  name: z.string().min(2).max(150),
  email: z.string().email(),
  mobileNumber: z.string().max(20).optional(),
  department: z.string().max(100).optional(),
  designation: z.string().max(100).optional(),
  roleId: z.string().uuid(),
  status: z.enum(['INVITED', 'ACTIVE', 'INACTIVE']).optional(),
  initialPassword: z.string().min(8).optional(),
});

const updateSchema = createSchema.partial();

employeeRouter.get('/', requireAuth, requirePermission('employees:read'), async (req: AuthedRequest, res, next) => {
  try {
    const result = await employeeService.list({
      search: req.query.search as string | undefined,
      status: req.query.status as string | undefined,
      roleId: req.query.roleId as string | undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 50,
    });
    res.json({
      success: true,
      data: result.items,
      meta: { total: result.total, page: result.page, pageSize: result.pageSize, requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

employeeRouter.get('/:id', requireAuth, requirePermission('employees:read'), async (req: AuthedRequest, res, next) => {
  try {
    const data = await employeeService.getById(String(req.params.id));
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

employeeRouter.post('/', requireAuth, requirePermission('employees:write'), validateBody(createSchema), async (req: AuthedRequest, res, next) => {
  try {
    const data = await employeeService.create(req.body, req.user!.id);
    res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

employeeRouter.put('/:id', requireAuth, requirePermission('employees:write'), validateBody(updateSchema), async (req: AuthedRequest, res, next) => {
  try {
    const data = await employeeService.update(String(req.params.id), req.body, req.user!.id);
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

employeeRouter.delete('/:id', requireAuth, requirePermission('employees:write'), async (req: AuthedRequest, res, next) => {
  try {
    await employeeService.softDelete(String(req.params.id), req.user!.id);
    res.json({ success: true, data: { deleted: true }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

employeeRouter.post('/:id/reset-password', requireAuth, requirePermission('employees:write'), async (req: AuthedRequest, res, next) => {
  try {
    const data = await employeeService.initiatePasswordReset(String(req.params.id), req.user!.id);
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
