import { Router, type Request } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import {
  DEFAULT_MILESTONES, DEFAULT_SETTINGS, PROJECT_PRIORITIES, PROJECT_STATUSES, PROJECT_TYPES, VISIBILITY,
} from '@teamrefine/shared';
import { Project } from '../models/Project';
import { Client } from '../models/Client';
import { Task } from '../models/Task';
import { Milestone } from '../models/Milestone';
import { ProjectUpdate } from '../models/ProjectUpdate';
import { Quotation } from '../models/Quotation';
import { Payment } from '../models/Payment';
import { Document } from '../models/Document';
import { PortalAccess } from '../models/PortalAccess';
import { Activity } from '../models/Activity';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, ok, created } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit, diffObjects } from '../services/audit';
import { queueSync } from '../services/sheets';
import { notifyAdmins, notifyClient } from '../services/notification';
import { recomputeClientStats, recomputeProjectFinancials } from '../services/finance';
import { dataScopeFilter, type ScopeOptions } from '../services/rbac';

export const projectsRouter = Router();
projectsRouter.use(protect);

const projectSchema = z.object({
  name: z.string().min(1).max(160),
  client: z.string().min(1),
  type: z.enum(PROJECT_TYPES).default('Website Development'),
  description: z.string().optional(),
  requirements: z.string().optional(),
  scope: z.string().optional(),
  startDate: z.coerce.date().optional(),
  expectedDeadline: z.coerce.date().optional(),
  completedDate: z.coerce.date().optional(),
  budget: z.coerce.number().min(0).default(0),
  status: z.enum(PROJECT_STATUSES).default('Inquiry'),
  progress: z.coerce.number().min(0).max(100).default(0),
  priority: z.enum(PROJECT_PRIORITIES).default('Medium'),
  assignedTeam: z.array(z.string()).default([]),
  manager: z.string().optional(),
  technologies: z.array(z.string()).default([]),
  internalNotes: z.string().optional(),
  clientVisibleNotes: z.string().optional(),
  quotation: z.string().optional(),
  statusDescription: z.string().optional(),
});

const projectScope: ScopeOptions = { assignedFields: ['assignedTeam', 'manager', 'assignedTo'] };

function scoped(req: Request, filter: Record<string, unknown>, module: string, options?: ScopeOptions): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module, options)] };
}

function projectQuery(req: Request) {
  const regex = searchRegex(req.query.search as string | undefined);
  const filter: Record<string, unknown> = { deletedAt: null };
  if (regex) filter.$or = [{ name: regex }, { description: regex }, { projectId: regex }];
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.type) filter.type = String(req.query.type);
  if (req.query.priority) filter.priority = String(req.query.priority);
  if (req.query.client) filter.client = toObjectId(String(req.query.client)) ?? '';
  if (req.query.archived === 'true') filter.archived = true;
  else filter.archived = false;
  if (req.query.from || req.query.to) {
    filter.expectedDeadline = {
      ...(req.query.from ? { $gte: new Date(String(req.query.from)) } : {}),
      ...(req.query.to ? { $lte: new Date(String(req.query.to)) } : {}),
    };
  }
  return scoped(req, filter, 'projects', projectScope);
}

async function recordStatusMilestone(projectId: Types.ObjectId, status: string, description: string | undefined, userId?: string) {
  const count = await Milestone.countDocuments({ project: projectId, deletedAt: null });
  const milestone = await Milestone.create({
    milestoneId: await nextId(DEFAULT_SETTINGS.idPrefixes.milestone),
    project: projectId,
    name: status,
    description: description?.trim() || `Project status set to ${status}`,
    status: 'Completed',
    progress: 100,
    order: count,
    clientVisible: true,
    createdBy: userId,
  });
  queueSync('Milestones', milestone.toObject());
  return milestone;
}

projectsRouter.get('/', authorize('projects.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = projectQuery(req);
  const [projects, total] = await Promise.all([
    Project.find(filter).sort(getSort(req.query)).skip(skip).limit(limit)
      .populate('client', 'clientId name company').populate('manager', 'name').lean(),
    Project.countDocuments(filter),
  ]);
  ok(res, paginate(projects, total, page, limit));
}));

projectsRouter.get('/:id', authorize('projects.read'), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'projects', projectScope))
    .populate('client', 'clientId name company email')
    .populate('manager', 'name email')
    .populate('assignedTeam', 'name email');
  if (!project) throw ApiError.notFound('Project not found');
  await recomputeProjectFinancials(String(project._id));
  const fresh = await Project.findById(project._id)
    .populate('client', 'clientId name company email')
    .populate('manager', 'name email')
    .populate('assignedTeam', 'name email');
  const [tasks, milestones, updates, documents, quotations, payments, activities, portals] = await Promise.all([
    Task.find(scoped(req, { project: project._id, deletedAt: null }, 'tasks')).sort({ dueDate: 1 }).lean(),
    Milestone.find(scoped(req, { project: project._id, deletedAt: null }, 'milestones')).sort({ order: 1 }).lean(),
    ProjectUpdate.find(scoped(req, { project: project._id, deletedAt: null }, 'updates')).sort({ date: -1 }).lean(),
    Document.find(scoped(req, { project: project._id, deletedAt: null }, 'documents')).sort({ createdAt: -1 }).lean(),
    Quotation.find({ project: project._id, deletedAt: null }).sort({ createdAt: -1 }).lean(),
    Payment.find({ project: project._id, deletedAt: null }).sort({ date: -1 }).lean(),
    Activity.find(scoped(req, { project: project._id }, 'activities')).sort({ date: -1 }).limit(100).lean(),
    PortalAccess.find({ project: project._id }).select('-tokenHash').lean(),
  ]);
  ok(res, { ...fresh!.toObject(), tasks, milestones, updates, documents, quotations, payments, activities, portals });
}));

projectsRouter.post('/', authorize('projects.write'), validate(projectSchema), asyncHandler(async (req, res) => {
  const data = req.body as z.infer<typeof projectSchema>;
  const client = await Client.findOne(scoped(req, { _id: data.client, deletedAt: null }, 'clients'));
  if (!client) throw ApiError.badRequest('Client not found');
  const project = await Project.create({
    ...data,
    client: data.client,
    assignedTeam: data.assignedTeam.map((id) => toObjectId(id)).filter(Boolean),
    manager: toObjectId(data.manager),
    quotation: toObjectId(data.quotation),
    projectId: await nextId(DEFAULT_SETTINGS.idPrefixes.project),
    pendingAmount: data.budget,
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Project', entityId: project.projectId, action: 'create', req });
  queueSync('Projects', project.toObject());
  await recordStatusMilestone(project._id, project.status, 'Project created', req.user?.id);
  await recomputeClientStats(String(client._id));
  await notifyAdmins({ type: 'Project Update', title: 'Project created', message: `${project.name} was created for ${client.name}.`, entity: 'Project', entityId: String(project._id), link: `/app/projects/${project._id}` });
  created(res, project, 'Project created successfully');
}));

projectsRouter.put('/:id', authorize('projects.write'), authorizeAny('projects.assign', 'projects.write'), validate(projectSchema.partial()), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'projects', projectScope));
  if (!project) throw ApiError.notFound('Project not found');
  const before = project.toObject();
  const { statusDescription, ...rest } = req.body as Record<string, unknown>;
  const updates = { ...rest } as Record<string, unknown>;
  if ('assignedTeam' in updates) updates.assignedTeam = (updates.assignedTeam as string[]).map((id) => toObjectId(id)).filter(Boolean);
  if ('manager' in updates) updates.manager = toObjectId(updates.manager as string);
  if ('quotation' in updates) updates.quotation = toObjectId(updates.quotation as string);
  if (updates.status === 'Completed' && !before.completedDate) updates.completedDate = new Date();
  Object.assign(project, updates);
  project.updatedBy = req.user?.id as never;
  await project.save();
  const changes = diffObjects(before, project.toObject());
  await recordAudit({ entity: 'Project', entityId: project.projectId, action: 'update', req, changes });
  queueSync('Projects', project.toObject());
  await recomputeClientStats(String(project.client));
  if (before.status !== project.status) {
    await recordStatusMilestone(project._id, project.status, typeof statusDescription === 'string' ? statusDescription : undefined, req.user?.id);
    await Activity.create({ activityId: await nextId('ACT'), type: 'System', project: project._id, client: project.client, summary: `Project status changed from ${before.status} to ${project.status}`, performedBy: req.user?.id, createdBy: req.user?.id });
    if (project.portalAccess) {
      await notifyClient({
        type: 'Project Update', title: 'Project status updated',
        message: `The status of ${project.name} is now ${project.status}.`,
        entity: 'Project', entityId: String(project._id), portalAccessId: String(project.portalAccess), clientId: String(project.client),
      });
    }
  }
  ok(res, project, 'Project updated successfully');
}));

projectsRouter.put('/:id/progress', authorize('projects.write'), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.id }, 'projects', projectScope));
  if (!project) throw ApiError.notFound('Project not found');
  const before = project.toObject();
  const progress = Math.min(100, Math.max(0, Number(req.body?.progress ?? 0)));
  project.progress = progress;
  if (progress === 100 && project.status !== 'Completed') project.status = 'Completed';
  await project.save({ validateBeforeSave: false });
  queueSync('Projects', project.toObject());
  if (before.status !== project.status) {
    await recordStatusMilestone(project._id, project.status, undefined, req.user?.id);
  }
  ok(res, project, 'Progress updated');
}));

projectsRouter.get('/:id/updates', authorize('projects.read'), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'projects', projectScope));
  if (!project) throw ApiError.notFound('Project not found');
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { project: project._id, deletedAt: null };
  if (req.query.visibility) filter.visibility = String(req.query.visibility);
  const scopedFilter = scoped(req, filter, 'updates');
  const [updates, total] = await Promise.all([
    ProjectUpdate.find(scopedFilter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ProjectUpdate.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(updates, total, page, limit));
}));

projectsRouter.post('/:id/archive', authorize('projects.write'), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.id }, 'projects', projectScope));
  if (!project) throw ApiError.notFound('Project not found');
  project.archived = req.body?.archived ?? true;
  await project.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'Project', entityId: project.projectId, action: 'update', req, changes: [{ field: 'archived', current: project.archived }] });
  ok(res, project, project.archived ? 'Project archived' : 'Project restored');
}));

projectsRouter.post('/:id/duplicate', authorize('projects.write'), asyncHandler(async (req, res) => {
  const source = await Project.findOne(scoped(req, { _id: req.params.id }, 'projects', projectScope));
  if (!source) throw ApiError.notFound('Project not found');
  const duplicate = await Project.create({
    name: `${source.name} (Copy)`,
    client: source.client,
    type: source.type,
    description: source.description,
    requirements: source.requirements,
    scope: source.scope,
    expectedDeadline: source.expectedDeadline,
    budget: source.budget,
    priority: source.priority,
    assignedTeam: source.assignedTeam,
    manager: source.manager,
    technologies: source.technologies,
    internalNotes: source.internalNotes,
    clientVisibleNotes: source.clientVisibleNotes,
    projectId: await nextId(DEFAULT_SETTINGS.idPrefixes.project),
    status: 'Inquiry',
    progress: 0,
    amountPaid: 0,
    pendingAmount: source.budget,
    completedDate: undefined,
    portalAccess: undefined,
    archived: false,
    createdBy: req.user?.id,
    isDemo: source.isDemo,
  });
  queueSync('Projects', duplicate.toObject());
  created(res, duplicate, 'Project duplicated');
}));

projectsRouter.post('/:id/milestones/generate', authorize('projects.write'), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.id }, 'projects', projectScope));
  if (!project) throw ApiError.notFound('Project not found');
  const existing = await Milestone.countDocuments(scoped(req, { project: project._id }, 'milestones'));
  if (existing) throw ApiError.conflict('Milestones already exist for this project');
  const milestonePayloads = [];
  for (const [index, name] of DEFAULT_MILESTONES.entries()) {
    milestonePayloads.push({
      milestoneId: await nextId(DEFAULT_SETTINGS.idPrefixes.milestone),
      project: project._id,
      name,
      order: index,
      status: index === 0 ? 'In Progress' : 'Pending',
      clientVisible: true,
      createdBy: req.user?.id,
    });
  }
  const milestones = await Milestone.create(milestonePayloads);
  for (const milestone of milestones) queueSync('Milestones', milestone.toObject());
  created(res, milestones, `${milestones.length} milestones created`);
}));

projectsRouter.post('/:id/updates', authorize('projects.write'), validate(z.object({
  title: z.string().min(1), description: z.string().min(1),
  visibility: z.enum(VISIBILITY).default('Client Visible'),
  attachments: z.array(z.string()).default([]),
})), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.id }, 'projects', projectScope));
  if (!project) throw ApiError.notFound('Project not found');
  const update = await ProjectUpdate.create({
    updateId: await nextId('UPD'),
    project: project._id,
    title: req.body.title,
    description: req.body.description,
    visibility: req.body.visibility,
    attachments: (req.body.attachments as string[]).map((id: string) => toObjectId(id)).filter(Boolean),
    author: req.user?.id,
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'ProjectUpdate', entityId: update.updateId, action: 'create', req });
  queueSync('ProjectUpdates', update.toObject());
  if (update.visibility === 'Client Visible' && project.portalAccess) {
    await notifyClient({
      type: 'Project Update', title: `New update: ${update.title}`, message: update.description,
      entity: 'ProjectUpdate', entityId: String(update._id), portalAccessId: String(project.portalAccess), clientId: String(project.client), settingKey: 'clientFeedback',
    });
  }
  created(res, update, 'Project update posted');
}));

projectsRouter.delete('/:id', authorize('projects.delete'), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.params.id }, 'projects', projectScope));
  if (!project) throw ApiError.notFound('Project not found');
  project.deletedAt = new Date();
  project.archived = true;
  await project.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'Project', entityId: project.projectId, action: 'delete', req });
  ok(res, { deleted: true }, 'Project deleted');
}));
