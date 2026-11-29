import { Router, type Request } from 'express';
import { z } from 'zod';
import { DEFAULT_SETTINGS, FOLLOWUP_STATUSES, FOLLOWUP_TYPES, LEAD_PRIORITIES } from '@teamrefine/shared';
import { FollowUp } from '../models/FollowUp';
import { Lead } from '../models/Lead';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, ok, created } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit, diffObjects } from '../services/audit';
import { queueSync } from '../services/sheets';
import { dataScopeFilter } from '../services/rbac';

export const followUpsRouter = Router();
followUpsRouter.use(protect);

const followUpSchema = z.object({
  lead: z.string().optional(),
  client: z.string().optional(),
  type: z.enum(FOLLOWUP_TYPES).default('Phone call'),
  dueDate: z.coerce.date(),
  time: z.string().optional(),
  notes: z.string().optional(),
  status: z.enum(FOLLOWUP_STATUSES).default('Pending'),
  priority: z.enum(LEAD_PRIORITIES).default('Medium'),
  assignedTo: z.string().optional(),
});

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

function query(req: Request) {
  const filter: Record<string, unknown> = { deletedAt: null };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.notes = regex;
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.type) filter.type = String(req.query.type);
  if (req.query.lead) filter.lead = toObjectId(String(req.query.lead)) ?? '';
  if (req.query.client) filter.client = toObjectId(String(req.query.client)) ?? '';
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  if (req.query.view === 'today') { filter.dueDate = { $gte: start, $lt: end }; filter.status = 'Pending'; }
  if (req.query.view === 'upcoming') { filter.dueDate = { $gte: end }; filter.status = 'Pending'; }
  if (req.query.view === 'overdue') { filter.dueDate = { $lt: start }; filter.status = 'Pending'; }
  return scoped(req, filter, 'followups');
}

followUpsRouter.get('/', authorize('followups.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = query(req);
  const [items, total] = await Promise.all([
    FollowUp.find(filter).sort(getSort(req.query, 'dueDate')).skip(skip).limit(limit)
      .populate('lead', 'fullName leadId company email').populate('client', 'name clientId company email').populate('assignedTo', 'name email').lean(),
    FollowUp.countDocuments(filter),
  ]);
  ok(res, paginate(items, total, page, limit));
}));

followUpsRouter.post('/', authorize('followups.write'), validate(followUpSchema), asyncHandler(async (req, res) => {
  if (req.body.lead && !Lead.exists(scoped(req, { _id: toObjectId(req.body.lead), deletedAt: null }, 'leads'))) {
    throw ApiError.forbidden('You can only schedule follow-ups for your own leads');
  }
  const followUp = await FollowUp.create({
    ...req.body,
    lead: toObjectId(req.body.lead),
    client: toObjectId(req.body.client),
    assignedTo: toObjectId(req.body.assignedTo),
    followUpId: await nextId(DEFAULT_SETTINGS.idPrefixes.followup),
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'FollowUp', entityId: followUp.followUpId, action: 'create', req });
  queueSync('FollowUps', followUp.toObject());
  created(res, followUp, 'Follow-up scheduled');
}));

followUpsRouter.put('/:id', authorize('followups.write'), validate(followUpSchema.partial()), asyncHandler(async (req, res) => {
  const followUp = await FollowUp.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'followups'));
  if (!followUp) throw ApiError.notFound('Follow-up not found');
  const before = followUp.toObject();
  const updates = { ...req.body } as Record<string, unknown>;
  if ('lead' in updates) updates.lead = toObjectId(updates.lead as string);
  if ('client' in updates) updates.client = toObjectId(updates.client as string);
  if ('assignedTo' in updates) updates.assignedTo = toObjectId(updates.assignedTo as string);
  if (updates.status === 'Completed' && before.status !== 'Completed') updates.completedAt = new Date();
  Object.assign(followUp, updates);
  followUp.updatedBy = req.user?.id as never;
  await followUp.save();
  await recordAudit({ entity: 'FollowUp', entityId: followUp.followUpId, action: 'update', req, changes: diffObjects(before, followUp.toObject()) });
  queueSync('FollowUps', followUp.toObject());
  ok(res, followUp, 'Follow-up updated');
}));

followUpsRouter.post('/:id/complete', authorize('followups.write'), authorizeAny('followups.complete', 'followups.write'), asyncHandler(async (req, res) => {
  const followUp = await FollowUp.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'followups'));
  if (!followUp) throw ApiError.notFound('Follow-up not found');
  followUp.status = 'Completed';
  followUp.completedAt = new Date();
  await followUp.save({ validateBeforeSave: false });
  queueSync('FollowUps', followUp.toObject());
  ok(res, followUp, 'Follow-up completed');
}));

followUpsRouter.delete('/:id', authorize('followups.write'), asyncHandler(async (req, res) => {
  const followUp = await FollowUp.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'followups'));
  if (!followUp) throw ApiError.notFound('Follow-up not found');
  followUp.deletedAt = new Date();
  await followUp.save({ validateBeforeSave: false });
  ok(res, { deleted: true }, 'Follow-up deleted');
}));
