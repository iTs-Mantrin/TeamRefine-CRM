import { Router, type Request } from 'express';
import { z } from 'zod';
import { CLIENT_STATUSES, DEFAULT_SETTINGS } from '@teamrefine/shared';
import { Client } from '../models/Client';
import { Project } from '../models/Project';
import { Quotation } from '../models/Quotation';
import { Payment } from '../models/Payment';
import { Document } from '../models/Document';
import { Activity } from '../models/Activity';
import { PortalAccess } from '../models/PortalAccess';
import { protect, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, ok, created } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit, diffObjects } from '../services/audit';
import { queueSync } from '../services/sheets';
import { recomputeClientStats } from '../services/finance';
import { dataScopeFilter } from '../services/rbac';

export const clientsRouter = Router();
clientsRouter.use(protect);

const clientSchema = z.object({
  name: z.string().min(1).max(120),
  company: z.string().optional(),
  email: z.string().email(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  gstin: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  postalCode: z.string().optional(),
  website: z.string().optional(),
  businessCategory: z.string().optional(),
  source: z.string().optional(),
  notes: z.string().optional(),
  status: z.enum(CLIENT_STATUSES).default('Active'),
  onboardedAt: z.coerce.date().optional(),
  tags: z.array(z.string()).default([]),
});

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

function clientQuery(req: Request) {
  const regex = searchRegex(req.query.search as string | undefined);
  const filter: Record<string, unknown> = { deletedAt: null };
  if (regex) filter.$or = [{ name: regex }, { company: regex }, { email: regex }, { phone: regex }];
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.from || req.query.to) {
    filter.onboardedAt = {
      ...(req.query.from ? { $gte: new Date(String(req.query.from)) } : {}),
      ...(req.query.to ? { $lte: new Date(String(req.query.to)) } : {}),
    };
  }
  return scoped(req, filter, 'clients');
}

clientsRouter.get('/', authorize('clients.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = clientQuery(req);
  const [clients, total] = await Promise.all([
    Client.find(filter).sort(getSort(req.query)).skip(skip).limit(limit).lean(),
    Client.countDocuments(filter),
  ]);
  ok(res, paginate(clients, total, page, limit));
}));

clientsRouter.get('/:id', authorize('clients.read'), asyncHandler(async (req, res) => {
  const client = await Client.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'clients'));
  if (!client) throw ApiError.notFound('Client not found');
  await recomputeClientStats(String(client._id));
  const refreshed = await Client.findById(client._id);
  const [projects, quotations, payments, documents, activities, portals] = await Promise.all([
    Project.find(scoped(req, { client: client._id, deletedAt: null }, 'projects')).sort({ createdAt: -1 }).lean(),
    Quotation.find(scoped(req, { client: client._id, deletedAt: null }, 'quotations')).sort({ createdAt: -1 }).lean(),
    Payment.find(scoped(req, { client: client._id, deletedAt: null }, 'payments')).sort({ date: -1 }).lean(),
    Document.find(scoped(req, { client: client._id, deletedAt: null }, 'documents')).sort({ createdAt: -1 }).lean(),
    Activity.find(scoped(req, { client: client._id }, 'activities')).sort({ date: -1 }).limit(100).lean(),
    PortalAccess.find(scoped(req, { client: client._id }, 'portal')).select('-tokenHash').lean(),
  ]);
  ok(res, { ...refreshed!.toObject(), projects, quotations, payments, documents, activities, portals });
}));

clientsRouter.post('/', authorize('clients.write'), validate(clientSchema), asyncHandler(async (req, res) => {
  const client = await Client.create({
    ...req.body,
    clientId: await nextId(DEFAULT_SETTINGS.idPrefixes.client),
    onboardedAt: (req.body as z.infer<typeof clientSchema>).onboardedAt ?? new Date(),
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Client', entityId: client.clientId, action: 'create', req });
  queueSync('Clients', client.toObject());
  created(res, client, 'Client created successfully');
}));

clientsRouter.put('/:id', authorize('clients.write'), validate(clientSchema.partial()), asyncHandler(async (req, res) => {
  const client = await Client.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'clients'));
  if (!client) throw ApiError.notFound('Client not found');
  const before = client.toObject();
  Object.assign(client, req.body);
  client.updatedBy = req.user?.id as never;
  await client.save();
  await recordAudit({ entity: 'Client', entityId: client.clientId, action: 'update', req, changes: diffObjects(before, client.toObject()) });
  queueSync('Clients', client.toObject());
  ok(res, client, 'Client updated successfully');
}));

clientsRouter.post('/:id/notes', authorize('clients.write'), asyncHandler(async (req, res) => {
  const client = await Client.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'clients'));
  if (!client) throw ApiError.notFound('Client not found');
  const summary = String(req.body?.summary ?? req.body?.content ?? req.body?.notes ?? '').trim();
  if (!summary) throw ApiError.badRequest('Note is required');
  const activity = await Activity.create({
    activityId: await nextId('ACT'),
    type: 'Note',
    summary,
    client: client._id,
    outcome: req.body?.outcome,
    nextAction: req.body?.nextAction,
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Activity', entityId: String(activity._id), action: 'create', req });
  created(res, activity, 'Note added');
}));

clientsRouter.delete('/:id', authorize('clients.delete'), asyncHandler(async (req, res) => {
  const client = await Client.findOne(scoped(req, { _id: req.params.id }, 'clients'));
  if (!client) throw ApiError.notFound('Client not found');
  client.deletedAt = new Date();
  client.status = 'Archived';
  await client.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'Client', entityId: client.clientId, action: 'delete', req });
  ok(res, { deleted: true }, 'Client archived');
}));
