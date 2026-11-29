import { Router, type Request } from 'express';
import { z } from 'zod';
import { VISIBILITY } from '@teamrefine/shared';
import { ProjectUpdate } from '../models/ProjectUpdate';
import { Project } from '../models/Project';
import { protect, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit } from '../services/audit';
import { queueSync } from '../services/sheets';
import { notifyClient } from '../services/notification';
import { dataScopeFilter } from '../services/rbac';

export const updatesRouter = Router();
updatesRouter.use(protect);

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

const updateSchema = z.object({
  project: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  visibility: z.enum(VISIBILITY).default('Client Visible'),
  date: z.coerce.date().optional(),
  attachments: z.array(z.string()).default([]),
});

updatesRouter.get('/', authorize('updates.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { deletedAt: null };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.$or = [{ title: regex }, { description: regex }];
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.visibility) filter.visibility = String(req.query.visibility);
  const scopedFilter = scoped(req, filter, 'updates');
  const [items, total] = await Promise.all([
    ProjectUpdate.find(scopedFilter).sort({ date: -1 }).skip(skip).limit(limit)
      .populate('project', 'projectId name').populate('author', 'name').lean(),
    ProjectUpdate.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(items, total, page, limit));
}));

updatesRouter.post('/', authorize('updates.write'), validate(updateSchema), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.body.project, deletedAt: null }, 'projects'));
  if (!project) throw ApiError.notFound('Project not found');
  const update = await ProjectUpdate.create({
    ...req.body,
    attachments: (req.body.attachments as string[]).map((id: string) => toObjectId(id)).filter(Boolean),
    updateId: await nextId('UPD'),
    author: req.user?.id,
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'ProjectUpdate', entityId: update.updateId, action: 'create', req });
  queueSync('ProjectUpdates', update.toObject());
  if (update.visibility === 'Client Visible' && project.portalAccess) {
    await notifyClient({ type: 'Project Update', title: update.title, message: update.description, entity: 'ProjectUpdate', entityId: String(update._id), portalAccessId: String(project.portalAccess), clientId: String(project.client) });
  }
  created(res, update, 'Project update posted');
}));

updatesRouter.put('/:id', authorize('updates.write'), validate(updateSchema.partial()), asyncHandler(async (req, res) => {
  const update = await ProjectUpdate.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'updates'));
  if (!update) throw ApiError.notFound('Update not found');
  Object.assign(update, req.body);
  update.updatedBy = req.user?.id as never;
  await update.save();
  queueSync('ProjectUpdates', update.toObject());
  ok(res, update, 'Update modified');
}));

updatesRouter.delete('/:id', authorize('updates.write'), asyncHandler(async (req, res) => {
  const update = await ProjectUpdate.findOne(scoped(req, { _id: req.params.id }, 'updates'));
  if (!update) throw ApiError.notFound('Update not found');
  update.deletedAt = new Date();
  await update.save({ validateBeforeSave: false });
  ok(res, { deleted: true }, 'Update deleted');
}));
