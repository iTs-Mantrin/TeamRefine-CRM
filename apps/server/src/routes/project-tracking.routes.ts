import { Router, type Request } from 'express';
import { Project } from '../models/Project';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { dataScopeFilter } from '../services/rbac';
import { projectHealth, projectTimeline, workload } from '../services/project-tracking';

export const projectTrackingRouter = Router();
projectTrackingRouter.use(protect);

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

projectTrackingRouter.get('/health/:projectId', authorize('projects.read'), authorizeAny('reports.view', 'reports.read', 'projects.read'), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.projectId, deletedAt: null }, 'projects')).select('_id').lean();
  if (!project) throw ApiError.notFound('Project not found');
  ok(res, await projectHealth(req.params.projectId));
}));

projectTrackingRouter.get('/workload', authorize('team.read'), authorizeAny('reports.view', 'reports.read', 'team.read'), asyncHandler(async (req, res) => {
  const userId = req.query.userId ?? req.query.user;
  ok(res, await workload(userId ? String(userId) : undefined));
}));

projectTrackingRouter.get('/timeline/:projectId', authorize('projects.read'), authorizeAny('reports.view', 'reports.read', 'projects.read'), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.projectId, deletedAt: null }, 'projects')).select('_id').lean();
  if (!project) throw ApiError.notFound('Project not found');
  ok(res, await projectTimeline(req.params.projectId));
}));
