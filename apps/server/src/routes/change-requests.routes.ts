import { Router, type Request } from 'express';
import { z } from 'zod';
import { CHANGE_REQUEST_STATUSES } from '@teamrefine/shared';
import { ChangeRequest } from '../models/ChangeRequest';
import { Project } from '../models/Project';
import { Client } from '../models/Client';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { toObjectId } from '../utils/query';
import { diffObjects, recordAudit } from '../services/audit';
import { createChangeRequest, decideChangeRequest } from '../services/project-tracking';
import { dataScopeFilter, type ScopeOptions } from '../services/rbac';

export const changeRequestsRouter = Router();
changeRequestsRouter.use(protect);

const changeRequestScope: ScopeOptions = { assignedFields: ['requestedBy', 'assignedTo'] };

function scoped(req: Request, filter: Record<string, unknown>, module: string, options?: ScopeOptions): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module, options)] };
}

const changeRequestSchema = z.object({
  project: z.string().min(1),
  client: z.string().optional(),
  title: z.string().min(1),
  description: z.string().min(1),
  requestedBy: z.string().optional(),
  impact: z.string().optional(),
  estimatedCost: z.coerce.number().min(0).default(0),
  estimatedDays: z.coerce.number().min(0).default(0),
  status: z.enum(CHANGE_REQUEST_STATUSES).default('Pending'),
});

const changeRequestUpdateSchema = changeRequestSchema.partial();

const decisionSchema = z.object({
  status: z.enum(['Approved', 'Rejected', 'Completed']),
  notes: z.string().optional(),
});

changeRequestsRouter.get('/', authorize('changeRequests.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { deletedAt: null };
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.client) filter.client = toObjectId(String(req.query.client)) ?? '';
  const scopedFilter = scoped(req, filter, 'changeRequests', changeRequestScope);
  const [changeRequests, total] = await Promise.all([
    ChangeRequest.find(scopedFilter).sort(getSort(req.query)).skip(skip).limit(limit)
      .populate('project', 'projectId name')
      .populate('client', 'clientId name')
      .populate('requestedBy', 'name email')
      .lean(),
    ChangeRequest.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(changeRequests, total, page, limit));
}));

changeRequestsRouter.get('/:id', authorize('changeRequests.read'), asyncHandler(async (req, res) => {
  const changeRequest = await ChangeRequest.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'changeRequests', changeRequestScope))
    .populate('project', 'projectId name')
    .populate('client', 'clientId name email')
    .populate('requestedBy', 'name email');
  if (!changeRequest) throw ApiError.notFound('Change request not found');
  ok(res, changeRequest);
}));

changeRequestsRouter.post('/', authorize('changeRequests.write'), asyncHandler(async (req, res) => {
  const data = changeRequestSchema.parse(req.body);
  if (!await Project.exists(scoped(req, { _id: data.project, deletedAt: null }, 'projects'))) throw ApiError.badRequest('Project not found');
  if (data.client && !await Client.exists(scoped(req, { _id: data.client, deletedAt: null }, 'clients'))) throw ApiError.badRequest('Client not found');
  const changeRequest = await createChangeRequest(data, req);
  created(res, changeRequest, 'Change request created');
}));

changeRequestsRouter.put('/:id', authorize('changeRequests.write'), asyncHandler(async (req, res) => {
  const data = changeRequestUpdateSchema.parse(req.body);
  const changeRequest = await ChangeRequest.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'changeRequests', changeRequestScope));
  if (!changeRequest) throw ApiError.notFound('Change request not found');

  const before = changeRequest.toObject();
  const updates = { ...data } as Record<string, unknown>;
  if ('project' in updates) updates.project = toObjectId(String(updates.project)) ?? '';
  if ('client' in updates) updates.client = updates.client ? toObjectId(String(updates.client)) ?? '' : null;
  if ('requestedBy' in updates) updates.requestedBy = updates.requestedBy ? toObjectId(String(updates.requestedBy)) ?? '' : null;
  Object.assign(changeRequest, updates);
  changeRequest.updatedBy = req.user?.id as never;
  await changeRequest.save();

  await recordAudit({
    entity: 'ChangeRequest',
    entityId: changeRequest.code,
    action: 'update',
    req,
    changes: diffObjects(before, changeRequest.toObject()),
  });
  ok(res, changeRequest, 'Change request updated');
}));

changeRequestsRouter.post('/:id/decision', authorize('changeRequests.write'), authorizeAny('changeRequests.approve', 'changeRequests.write'), asyncHandler(async (req, res) => {
  const data = decisionSchema.parse(req.body);
  if (!await ChangeRequest.exists(scoped(req, { _id: req.params.id, deletedAt: null }, 'changeRequests', changeRequestScope))) {
    throw ApiError.notFound('Change request not found');
  }
  const changeRequest = await decideChangeRequest(req.params.id, data, req);
  ok(res, changeRequest, 'Change request decision recorded');
}));

changeRequestsRouter.delete('/:id', authorize('changeRequests.write'), asyncHandler(async (req, res) => {
  const changeRequest = await ChangeRequest.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'changeRequests', changeRequestScope));
  if (!changeRequest) throw ApiError.notFound('Change request not found');
  changeRequest.deletedAt = new Date();
  await changeRequest.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'ChangeRequest', entityId: changeRequest.code, action: 'delete', req });
  ok(res, { deleted: true }, 'Change request deleted');
}));
