import { Router } from 'express';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import {
  agingReceivables,
  gstSummary,
  paymentReminders,
  projectProfit,
} from '../services/finance-advanced';

export const financeAdvancedRouter = Router();
financeAdvancedRouter.use(protect, authorize('reports.read'), authorizeAny('reports.view', 'reports.read'));

function dateRange(query: Record<string, unknown>) {
  const now = new Date();
  const from = query.from
    ? new Date(String(query.from))
    : new Date(now.getFullYear(), 0, 1);
  const to = query.to ? new Date(String(query.to)) : now;
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw ApiError.badRequest('Invalid date range');
  }
  if (to < from) throw ApiError.badRequest('Invalid date range');
  return { from, to };
}

financeAdvancedRouter.get('/gst', asyncHandler(async (req, res) => {
  const { from, to } = dateRange(req.query as Record<string, unknown>);
  ok(res, await gstSummary(from, to));
}));

financeAdvancedRouter.get('/profit', asyncHandler(async (req, res) => {
  const projectId = req.query.project ?? req.query.projectId;
  ok(res, await projectProfit(projectId ? String(projectId) : undefined));
}));

financeAdvancedRouter.get('/aging', asyncHandler(async (_req, res) => {
  ok(res, await agingReceivables());
}));

financeAdvancedRouter.get('/reminders', asyncHandler(async (_req, res) => {
  ok(res, await paymentReminders());
}));
