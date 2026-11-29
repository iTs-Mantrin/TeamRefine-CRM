import { Router, type Request } from 'express';
import { z } from 'zod';
import { TIME_LOG_STATUSES } from '@teamrefine/shared';
import { TimeLog } from '../models/TimeLog';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { toObjectId } from '../utils/query';
import { diffObjects, recordAudit } from '../services/audit';
import { approveTimeLog, logTime, projectHealth, workload } from '../services/project-tracking';
import { dataScopeFilter, type ScopeOptions } from '../services/rbac';

export const timeLogsRouter = Router();
timeLogsRouter.use(protect);

const timeLogSchema = z.object({
  project: z.string().min(1),
  task: z.string().optional(),
  user: z.string().optional(),
  date: z.coerce.date(),
  hours: z.coerce.number().min(0.25).max(24),
  description: z.string().min(1),
  billable: z.boolean().default(true),
  status: z.enum(TIME_LOG_STATUSES).default('Draft'),
  tags: z.array(z.string()).default([]),
});

const timeLogUpdateSchema = timeLogSchema.partial();

const timeLogScope: ScopeOptions = { assignedFields: ['user', 'assignedTo'] };

function scoped(req: Request, filter: Record<string, unknown>, module: string, options?: ScopeOptions): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module, options)] };
}

function timeLogQuery(req: Request) {
  const filter: Record<string, unknown> = { deletedAt: null };
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.user) filter.user = toObjectId(String(req.query.user)) ?? '';
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.from || req.query.to) {
    filter.date = {
      ...(req.query.from ? { $gte: new Date(String(req.query.from)) } : {}),
      ...(req.query.to ? { $lte: new Date(String(req.query.to)) } : {}),
    };
  }
  return scoped(req, filter, 'timeLogs', timeLogScope);
}

timeLogsRouter.get('/', authorize('timeLogs.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = timeLogQuery(req);
  const [timeLogs, total] = await Promise.all([
    TimeLog.find(filter).sort(getSort(req.query, 'date')).skip(skip).limit(limit)
      .populate('project', 'projectId name')
      .populate('task', 'taskId title')
      .populate('user', 'name email')
      .lean(),
    TimeLog.countDocuments(filter),
  ]);
  ok(res, paginate(timeLogs, total, page, limit));
}));

timeLogsRouter.get('/summary', authorize('timeLogs.read'), asyncHandler(async (req, res) => {
  const projectId = req.query.projectId ?? req.query.project;
  const userId = req.query.userId ?? req.query.user;
  if (projectId && !await Project.exists(scoped(req, { _id: String(projectId), deletedAt: null }, 'projects'))) {
    throw ApiError.notFound('Project not found');
  }
  const health = projectId ? await projectHealth(String(projectId)) : null;
  const teamWorkload = await workload(userId ? String(userId) : undefined);
  ok(res, { projectHealth: health, workload: teamWorkload });
}));

timeLogsRouter.post('/', authorize('timeLogs.write'), asyncHandler(async (req, res) => {
  const data = timeLogSchema.parse(req.body);
  if (!await Project.exists(scoped(req, { _id: data.project, deletedAt: null }, 'projects'))) throw ApiError.badRequest('Project not found');
  if (data.task && !await Task.exists(scoped(req, { _id: data.task, project: data.project, deletedAt: null }, 'tasks'))) {
    throw ApiError.badRequest('Task not found');
  }
  const timeLog = await logTime({ ...data, user: data.user ?? req.user!.id }, req);
  created(res, timeLog, 'Time log created');
}));

timeLogsRouter.put('/:id', authorize('timeLogs.write'), asyncHandler(async (req, res) => {
  const data = timeLogUpdateSchema.parse(req.body);
  const timeLog = await TimeLog.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'timeLogs', timeLogScope));
  if (!timeLog) throw ApiError.notFound('Time log not found');

  const before = timeLog.toObject();
  const updates = { ...data } as Record<string, unknown>;
  if ('project' in updates) updates.project = toObjectId(String(updates.project)) ?? '';
  if ('task' in updates) updates.task = updates.task ? toObjectId(String(updates.task)) ?? '' : null;
  if ('user' in updates) updates.user = toObjectId(String(updates.user)) ?? '';
  Object.assign(timeLog, updates);
  timeLog.updatedBy = req.user?.id as never;
  await timeLog.save();

  await recordAudit({
    entity: 'TimeLog',
    entityId: timeLog.code,
    action: 'update',
    req,
    changes: diffObjects(before, timeLog.toObject()),
  });
  ok(res, timeLog, 'Time log updated');
}));

timeLogsRouter.post('/:id/approve', authorize('timeLogs.write'), authorizeAny('timeLogs.approve', 'timeLogs.write'), asyncHandler(async (req, res) => {
  if (!await TimeLog.exists(scoped(req, { _id: req.params.id, deletedAt: null }, 'timeLogs', timeLogScope))) {
    throw ApiError.notFound('Time log not found');
  }
  const timeLog = await approveTimeLog(req.params.id, req);
  ok(res, timeLog, 'Time log approved');
}));

timeLogsRouter.delete('/:id', authorize('timeLogs.delete'), asyncHandler(async (req, res) => {
  const timeLog = await TimeLog.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'timeLogs', timeLogScope));
  if (!timeLog) throw ApiError.notFound('Time log not found');
  timeLog.deletedAt = new Date();
  await timeLog.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'TimeLog', entityId: timeLog.code, action: 'delete', req });
  ok(res, { deleted: true }, 'Time log deleted');
}));
