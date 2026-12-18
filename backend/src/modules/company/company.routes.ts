import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requireAuth, type AuthedRequest } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { companyService } from './company.service.js';

export const companyRouter = Router();

const gstinRegex = /^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const panRegex = /^$|^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

const updateCompanySchema = z.object({
  companyName: z.string().min(2).max(200).optional(),
  registeredName: z.string().min(2).max(200).optional(),
  gstin: z.string().regex(gstinRegex, 'Invalid 15-character GSTIN').optional().or(z.literal('')),
  pan: z.string().regex(panRegex, 'Invalid 10-character PAN').optional().or(z.literal('')),
  address: z.string().min(3).optional(),
  stateCode: z.string().min(1).max(5).optional(),
  stateName: z.string().min(2).max(100).optional(),
  pinCode: z.string().min(4).max(10).optional(),
  phone: z.string().max(30).optional(),
  email: z.string().email().optional().or(z.literal('')),
  website: z.string().max(255).optional(),
  upiId: z.string().max(100).optional(),
  signatoryName: z.string().max(150).optional(),
  logoDataUrl: z.string().optional(),
  signatureDataUrl: z.string().optional(),
  bankDetails: z.record(z.unknown()).optional(),
  invoiceDefaults: z.record(z.unknown()).optional(),
  numberingConfig: z.record(z.unknown()).optional(),
  templateNumberingConfigs: z.record(z.unknown()).optional(),
});

companyRouter.get('/', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const data = await companyService.getProfile();
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

companyRouter.put(
  '/',
  requireAuth,
  requireAnyPermission(['company:manage', 'settings:manage']),
  validateBody(updateCompanySchema),
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await companyService.updateProfile(req.body, req.user!.id);
      res.json({ success: true, data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
