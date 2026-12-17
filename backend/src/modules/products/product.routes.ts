import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission, type AuthedRequest } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { productService } from './product.service.js';

export const productRouter = Router();

const productSchema = z.object({
  sku: z.string().min(2).max(80),
  name: z.string().min(2).max(200),
  description: z.string().optional(),
  hsnSac: z.string().min(2).max(16),
  category: z.string().min(1).max(100),
  unit: z.string().min(1).max(30).default('NOS'),
  sellingPrice: z.number().min(0),
  costPrice: z.number().min(0).optional(),
  gstRate: z.number().min(0).max(100),
  taxPreference: z.enum(['TAXABLE', 'EXEMPT', 'NIL_RATED', 'NON_GST']).default('TAXABLE'),
  defaultDiscountPercent: z.number().min(0).max(100).optional(),
  isActive: z.boolean().optional(),
});

productRouter.get('/', requireAuth, requirePermission('products:read'), async (req: AuthedRequest, res, next) => {
  try {
    const includeCost = req.user!.permissions.includes('products:read_cost');
    const data = await productService.list(
      {
        search: req.query.search as string | undefined,
        includeInactive: req.query.includeInactive !== 'false',
      },
      includeCost
    );
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

productRouter.post('/', requireAuth, requirePermission('products:write'), validateBody(productSchema), async (req: AuthedRequest, res, next) => {
  try {
    const includeCost = req.user!.permissions.includes('products:read_cost');
    const data = await productService.create(req.body, req.user!.id, includeCost);
    res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

productRouter.put('/:id', requireAuth, requirePermission('products:write'), validateBody(productSchema.partial()), async (req: AuthedRequest, res, next) => {
  try {
    const includeCost = req.user!.permissions.includes('products:read_cost');
    const data = await productService.update(String(req.params.id), req.body, req.user!.id, includeCost);
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
