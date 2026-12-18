import { Router } from 'express';
import { requireAuth, requirePermission, type AuthedRequest } from '../../middleware/auth.js';
import { reportService } from './report.service.js';

export const reportRouter = Router();

reportRouter.get('/dashboard/metrics', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const data = await reportService.getDashboardMetrics(req.user!, {
      preset: req.query.preset as string | undefined,
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
    });
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

reportRouter.get('/reports/sales', requireAuth, requirePermission('reports:financial'), async (req: AuthedRequest, res, next) => {
  try {
    const data = await reportService.getReportsBundle(req.user!, {
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
    });
    res.json({ success: true, data, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

reportRouter.get('/reports/gst', requireAuth, requirePermission('reports:financial'), async (req: AuthedRequest, res, next) => {
  try {
    const bundle = await reportService.getReportsBundle(req.user!, {
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
    });
    res.json({
      success: true,
      data: { gstByMode: bundle.gstByMode, summary: bundle.salesSummary, disclaimer: bundle.disclaimer },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

reportRouter.get('/reports/payments', requireAuth, requirePermission('reports:financial'), async (req: AuthedRequest, res, next) => {
  try {
    const bundle = await reportService.getReportsBundle(req.user!, {});
    res.json({ success: true, data: bundle.paymentSummary, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

reportRouter.get('/reports/outstanding', requireAuth, requirePermission('reports:financial'), async (req: AuthedRequest, res, next) => {
  try {
    const bundle = await reportService.getReportsBundle(req.user!, {});
    res.json({
      success: true,
      data: { customerSummary: bundle.customerSummary, overdueInvoices: bundle.overdueInvoices },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

reportRouter.get('/reports/invoices', requireAuth, requirePermission('reports:financial'), async (req: AuthedRequest, res, next) => {
  try {
    const bundle = await reportService.getReportsBundle(req.user!, {
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
    });
    res.json({ success: true, data: bundle.allIssuedInvoices, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
