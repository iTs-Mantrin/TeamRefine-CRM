import { Router, type Request } from 'express';
import { z } from 'zod';
import { ACTIVITY_TYPES } from '@teamrefine/shared';
import { Activity } from '../models/Activity';
import { Lead } from '../models/Lead';
import { protect, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit } from '../services/audit';
import { queueSync } from '../services/sheets';
import { dataScopeFilter } from '../services/rbac';

export const activitiesRouter = Router();
activitiesRouter.use(protect);

const activitySchema = z.object({
  type: z.enum(ACTIVITY_TYPES).default('Note'),
  lead: z.string().optional(),
  client: z.string().optional(),
  project: z.string().optional(),
  summary: z.string().min(1),
  outcome: z.string().optional(),
  nextAction: z.string().optional(),
  relatedFollowUp: z.string().optional(),
  date: z.coerce.date().optional(),
});

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

activitiesRouter.get('/', authorize('activities.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { deletedAt: null };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.summary = regex;
  if (req.query.type) filter.type = String(req.query.type);
  if (req.query.lead) filter.lead = toObjectId(String(req.query.lead)) ?? '';
  if (req.query.client) filter.client = toObjectId(String(req.query.client)) ?? '';
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  const scopedFilter = scoped(req, filter, 'activities');
  const [items, total] = await Promise.all([
    Activity.find(scopedFilter).sort({ date: -1 }).skip(skip).limit(limit)
      .populate('lead', 'fullName').populate('client', 'name').populate('project', 'name').populate('performedBy', 'name').lean(),
    Activity.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(items, total, page, limit));
}));

activitiesRouter.post('/', authorize('activities.write'), validate(activitySchema), asyncHandler(async (req, res) => {
  if (req.body.lead && !Lead.exists(scoped(req, { _id: toObjectId(req.body.lead), deletedAt: null }, 'leads'))) {
    throw ApiError.forbidden('You can only log activity against your own leads');
  }
  const activity = await Activity.create({
    ...req.body,
    lead: toObjectId(req.body.lead),
    client: toObjectId(req.body.client),
    project: toObjectId(req.body.project),
    relatedFollowUp: toObjectId(req.body.relatedFollowUp),
    activityId: await nextId('ACT'),
    performedBy: req.user?.id,
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Activity', entityId: activity.activityId, action: 'create', req });
  queueSync('Activities', activity.toObject());
  created(res, activity, 'Activity recorded');
}));

activitiesRouter.delete('/:id', authorize('activities.write'), asyncHandler(async (req, res) => {
  const activity = await Activity.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'activities'));
  if (!activity) throw ApiError.notFound('Activity not found');
  activity.deletedAt = new Date();
  await activity.save({ validateBeforeSave: false });
  ok(res, { deleted: true }, 'Activity deleted');
}));
