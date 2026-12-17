import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission, type AuthedRequest } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { customerService } from './customer.service.js';

export const customerRouter = Router();

const gstinRegex = /^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const panRegex = /^$|^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

const customerSchema = z.object({
  customerCode: z.string().min(2).max(50),
  name: z.string().min(2).max(200),
  customerType: z.enum(['B2B', 'B2C', 'EXPORT', 'GOVERNMENT']).default('B2B'),
  email: z.string().email().optional().or(z.literal('')),
  mobileNumber: z.string().max(20).optional(),
  gstin: z.string().regex(gstinRegex, 'Invalid 15-character GSTIN').optional().or(z.literal('')),
  pan: z.string().regex(panRegex, 'Invalid 10-character PAN').optional().or(z.literal('')),
  billingAddress: z.string().min(3),
  shippingAddress: z.string().optional(),
  stateCode: z.string().min(1).max(5),
  stateName: z.string().min(2).max(100),
  pinCode: z.string().min(4).max(10),
  notes: z.string().optional(),
  isArchived: z.boolean().optional(),
});

customerRouter.get('/', requireAuth, requirePermission('customers:read'), async (req: AuthedRequest, res, next) => {
  try {
    const data = await customerService.list({
      search: req.query.search as string | undefined,
      includeArchived: req.query.includeArchived === 'true',
    });
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

customerRouter.get('/:id', requireAuth, requirePermission('customers:read'), async (req: AuthedRequest, res, next) => {
  try {
    const data = await customerService.getById(String(req.params.id));
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

customerRouter.post('/', requireAuth, requirePermission('customers:write'), validateBody(customerSchema), async (req: AuthedRequest, res, next) => {
  try {
    const data = await customerService.create(req.body, req.user!.id);
    res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

customerRouter.put('/:id', requireAuth, requirePermission('customers:write'), validateBody(customerSchema.partial()), async (req: AuthedRequest, res, next) => {
  try {
    const data = await customerService.update(String(req.params.id), req.body, req.user!.id);
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
