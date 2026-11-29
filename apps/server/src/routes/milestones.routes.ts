import { Router, type Request } from 'express';
import { z } from 'zod';
import { DEFAULT_SETTINGS, MILESTONE_STATUSES } from '@teamrefine/shared';
import { Milestone } from '../models/Milestone';
import { Project } from '../models/Project';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, ok, created } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, paginate } from '../utils/pagination';
import { toObjectId } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit, diffObjects } from '../services/audit';
import { queueSync } from '../services/sheets';
import { notifyClient } from '../services/notification';
import { dataScopeFilter } from '../services/rbac';

export const milestonesRouter = Router();
milestonesRouter.use(protect);

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

const milestoneSchema = z.object({
  project: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  dueDate: z.coerce.date().optional(),
  status: z.enum(MILESTONE_STATUSES).default('Pending'),
  progress: z.coerce.number().min(0).max(100).default(0),
  clientVisible: z.boolean().default(true),
  notes: z.string().optional(),
  order: z.coerce.number().default(0),
});

milestonesRouter.get('/', authorize('milestones.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { deletedAt: null };
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.status) filter.status = String(req.query.status);
  const scopedFilter = scoped(req, filter, 'milestones');
  const [milestones, total] = await Promise.all([
    Milestone.find(scopedFilter).sort({ project: 1, order: 1 }).skip(skip).limit(limit)
      .populate('project', 'projectId name').lean(),
    Milestone.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(milestones, total, page, limit));
}));

milestonesRouter.post('/', authorize('milestones.write'), validate(milestoneSchema), asyncHandler(async (req, res) => {
  if (!await Project.exists(scoped(req, { _id: req.body.project, deletedAt: null }, 'projects'))) throw ApiError.badRequest('Project not found');
  const milestone = await Milestone.create({
    ...req.body,
    milestoneId: await nextId(DEFAULT_SETTINGS.idPrefixes.milestone),
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Milestone', entityId: milestone.milestoneId, action: 'create', req });
  queueSync('Milestones', milestone.toObject());
  created(res, milestone, 'Milestone created');
}));

milestonesRouter.put('/:id', authorize('milestones.write'), validate(milestoneSchema.partial()), asyncHandler(async (req, res) => {
  const milestone = await Milestone.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'milestones'));
  if (!milestone) throw ApiError.notFound('Milestone not found');
  const before = milestone.toObject();
  const updates = { ...req.body } as Record<string, unknown>;
  if (updates.status === 'Completed' && before.status !== 'Completed') {
    updates.completedDate = new Date();
    updates.progress = 100;
  }
  Object.assign(milestone, updates);
  milestone.updatedBy = req.user?.id as never;
  await milestone.save();
  await recordAudit({ entity: 'Milestone', entityId: milestone.milestoneId, action: 'update', req, changes: diffObjects(before, milestone.toObject()) });
  queueSync('Milestones', milestone.toObject());
  if (before.status !== milestone.status && milestone.status === 'Completed') {
    const project = await Project.findOne(scoped(req, { _id: milestone.project }, 'projects'));
    if (project?.portalAccess && milestone.clientVisible) {
      await notifyClient({ type: 'Milestone Completed', title: `Milestone completed: ${milestone.name}`, message: `${milestone.name} has been marked complete.`, entity: 'Milestone', entityId: String(milestone._id), portalAccessId: String(project.portalAccess), clientId: String(project.client) });
    }
  }
  ok(res, milestone, 'Milestone updated');
}));

milestonesRouter.post('/:id/approve', authorize('milestones.write'), authorizeAny('milestones.complete', 'milestones.write'), asyncHandler(async (req, res) => {
  const milestone = await Milestone.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'milestones'));
  if (!milestone) throw ApiError.notFound('Milestone not found');
  const before = milestone.toObject();
  milestone.status = 'Completed';
  milestone.progress = 100;
  milestone.completedDate = new Date();
  milestone.updatedBy = req.user?.id as never;
  await milestone.save();
  await recordAudit({ entity: 'Milestone', entityId: milestone.milestoneId, action: 'approve', req, changes: diffObjects(before, milestone.toObject()) });
  queueSync('Milestones', milestone.toObject());
  ok(res, milestone, 'Milestone approved');
}));

milestonesRouter.delete('/:id', authorize('milestones.write'), asyncHandler(async (req, res) => {
  const milestone = await Milestone.findOne(scoped(req, { _id: req.params.id }, 'milestones'));
  if (!milestone) throw ApiError.notFound('Milestone not found');
  milestone.deletedAt = new Date();
  await milestone.save({ validateBeforeSave: false });
  ok(res, { deleted: true }, 'Milestone deleted');
}));
