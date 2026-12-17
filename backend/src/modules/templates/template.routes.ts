import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requireAuth, requirePermission, type AuthedRequest } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { dynamicFormService } from '../dynamic-forms/dynamicForm.service.js';
import { templateService } from './template.service.js';

export const templateRouter = Router();

const upsertTemplateSchema = z.object({
  id: z.string().optional(),
  code: z.string().min(2).max(80),
  name: z.string().min(2).max(150),
  description: z.string().optional(),
  category: z.string().min(2),
  supportsGst: z.boolean().default(true),
  defaultCurrency: z.string().length(3).default('INR'),
  paperSize: z.enum(['A4', 'A5', 'LETTER', 'CUSTOM']).default('A4'),
  orientation: z.enum(['portrait', 'landscape']).optional(),
  accentColor: z.string().optional(),
  sections: z.array(z.any()).min(1),
  fields: z.array(z.any()).min(1),
  calculations: z.array(z.any()).optional(),
  pdfBlocks: z.array(z.any()).optional(),
  pdfMappings: z.array(z.any()).optional(),
});

const validateFormSchema = z.object({
  mode: z.enum(['DRAFT', 'FINAL']).default('FINAL'),
  values: z.record(z.unknown()),
});

const calculateSchema = z.object({
  placeOfSupplyCode: z.string().optional(),
  taxType: z
    .enum([
      'AUTO',
      'INTRA_STATE_CGST_SGST',
      'INTRA_STATE_CGST_UTGST',
      'INTER_STATE_IGST',
      'IGST_SEZ_EXPORT',
      'EXEMPT_OR_ZERO',
    ])
    .optional(),
  targetInclusiveGrandTotal: z.number().nonnegative().optional().nullable(),
  currencyCode: z.string().optional(),
  isReverseCharge: z.boolean().optional(),
  invoiceDiscountType: z.enum(['NONE', 'FIXED', 'PERCENT']).optional(),
  invoiceDiscountValue: z.number().optional(),
  additionalCharges: z.number().optional(),
  items: z.array(z.any()).min(1),
});

templateRouter.get(
  '/categories',
  requireAuth,
  requireAnyPermission(['templates:read_published', 'templates:write']),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await templateService.listCategories();
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.get(
  '/',
  requireAuth,
  requireAnyPermission(['templates:read_published', 'templates:write']),
  async (req: AuthedRequest, res, next) => {
    try {
      const includeDrafts = req.user!.permissions.includes('templates:write');
      const data = await templateService.list(includeDrafts);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.post(
  '/',
  requireAuth,
  requirePermission('templates:write'),
  validateBody(upsertTemplateSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await templateService.create(req.body, req.user!.id);
      res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.get(
  '/:id',
  requireAuth,
  requireAnyPermission(['templates:read_published', 'templates:write']),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await templateService.getById(String(req.params.id));
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.put(
  '/:id',
  requireAuth,
  requirePermission('templates:write'),
  validateBody(upsertTemplateSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await templateService.updateDraft(String(req.params.id), req.body, req.user!.id);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('templates:archive'),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await templateService.archive(String(req.params.id), req.user!.id);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.post(
  '/:id/duplicate',
  requireAuth,
  requirePermission('templates:write'),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await templateService.duplicate(String(req.params.id), req.user!.id);
      res.status(201).json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.post(
  '/:id/publish',
  requireAuth,
  requirePermission('templates:publish'),
  async (req: AuthedRequest, res, next) => {
    try {
      const changeNote = (req.body as { changeNote?: string })?.changeNote || '';
      const data = await templateService.publish(String(req.params.id), changeNote, req.user!.id);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.post(
  '/:id/versions/:versionId/restore',
  requireAuth,
  requirePermission('templates:publish'),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await templateService.restoreVersion(String(req.params.id), String(req.params.versionId), req.user!.id);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.get(
  '/:id/versions',
  requireAuth,
  requirePermission('templates:write'),
  async (req: AuthedRequest, res, next) => {
    try {
      const tmpl = await templateService.getById(String(req.params.id));
      res.json({ success: true, data: tmpl.versions, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

// Dynamic Form Engine endpoints
templateRouter.get(
  '/:id/form-schema',
  requireAuth,
  requireAnyPermission(['templates:read_published', 'templates:write']),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await dynamicFormService.getFormSchema(String(req.params.id));
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.post(
  '/:id/validate',
  requireAuth,
  requirePermission('invoices:write_draft'),
  validateBody(validateFormSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const tmpl = await templateService.getById(String(req.params.id));
      const data = await dynamicFormService.validateDynamicInput(
        tmpl.activeVersionId,
        req.body.values,
        req.body.mode
      );
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

templateRouter.post(
  '/:id/calculate',
  requireAuth,
  requirePermission('invoices:write_draft'),
  validateBody(calculateSchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await dynamicFormService.calculateForTemplate(String(req.params.id), req.body);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
