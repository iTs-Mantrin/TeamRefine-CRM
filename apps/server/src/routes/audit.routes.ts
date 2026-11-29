import { Router } from 'express';
import { AuditLog } from '../models/AuditLog';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { getPagination, paginate } from '../utils/pagination';
import { workspaceFilter } from '../services/rbac';

export const auditRouter = Router();
auditRouter.use(protect, authorize('settings.read'), authorizeAny('audit.view', 'audit.read', 'settings.read'));

auditRouter.get('/', asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { ...workspaceFilter(req.user) };
  if (req.query.entity) filter.entity = String(req.query.entity);
  if (req.query.action) filter.action = String(req.query.action);
  if (req.query.actor) filter.actorName = String(req.query.actor);
  if (req.query.from || req.query.to) {
    filter.createdAt = {
      ...(req.query.from ? { $gte: new Date(String(req.query.from)) } : {}),
      ...(req.query.to ? { $lte: new Date(String(req.query.to)) } : {}),
    };
  }
  const [logs, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  ok(res, paginate(logs, total, page, limit));
}));
