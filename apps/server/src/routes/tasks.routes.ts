import { Router, type Request } from 'express';
import { z } from 'zod';
import { DEFAULT_SETTINGS, TASK_PRIORITIES, TASK_STATUSES } from '@teamrefine/shared';
import { Task } from '../models/Task';
import { Project } from '../models/Project';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, ok, created } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit, diffObjects } from '../services/audit';
import { queueSync } from '../services/sheets';
import { notifyAdmins } from '../services/notification';
import { dataScopeFilter } from '../services/rbac';

export const tasksRouter = Router();
tasksRouter.use(protect);

const taskSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().optional(),
  project: z.string().min(1),
  assignedTo: z.string().optional(),
  priority: z.enum(TASK_PRIORITIES).default('Medium'),
  estimatedHours: z.coerce.number().min(0).optional(),
  startDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  status: z.enum(TASK_STATUSES).default('To Do'),
  completion: z.coerce.number().min(0).max(100).default(0),
  internalNotes: z.string().optional(),
  clientVisible: z.boolean().default(false),
});

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

function taskQuery(req: Request) {
  const regex = searchRegex(req.query.search as string | undefined);
  const filter: Record<string, unknown> = { deletedAt: null };
  if (regex) filter.$or = [{ title: regex }, { description: regex }, { taskId: regex }];
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.priority) filter.priority = String(req.query.priority);
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.assignedTo) filter.assignedTo = toObjectId(String(req.query.assignedTo)) ?? '';
  if (req.query.clientVisible === 'true') filter.clientVisible = true;
  if (req.query.view === 'overdue') {
    filter.dueDate = { $lt: new Date() };
    filter.status = { $ne: 'Completed' };
  }
  if (req.query.from || req.query.to) {
    filter.dueDate = {
      ...(filter.dueDate as object),
      ...(req.query.from ? { $gte: new Date(String(req.query.from)) } : {}),
      ...(req.query.to ? { $lte: new Date(String(req.query.to)) } : {}),
    };
  }
  return scoped(req, filter, 'tasks');
}

tasksRouter.get('/', authorize('tasks.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = taskQuery(req);
  const [tasks, total] = await Promise.all([
    Task.find(filter).sort(getSort(req.query, 'dueDate')).skip(skip).limit(limit)
      .populate('project', 'projectId name status').populate('assignedTo', 'name email').lean(),
    Task.countDocuments(filter),
  ]);
  ok(res, paginate(tasks, total, page, limit));
}));

tasksRouter.get('/:id', authorize('tasks.read'), asyncHandler(async (req, res) => {
  const task = await Task.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'tasks')).populate('project', 'projectId name').populate('assignedTo', 'name');
  if (!task) throw ApiError.notFound('Task not found');
  ok(res, task);
}));

tasksRouter.post('/', authorize('tasks.write'), validate(taskSchema), asyncHandler(async (req, res) => {
  const data = req.body as z.infer<typeof taskSchema>;
  if (!await Project.exists(scoped(req, { _id: data.project }, 'projects'))) throw ApiError.badRequest('Project not found');
  const task = await Task.create({
    ...data,
    assignedTo: toObjectId(data.assignedTo),
    taskId: await nextId(DEFAULT_SETTINGS.idPrefixes.task),
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Task', entityId: task.taskId, action: 'create', req });
  queueSync('Tasks', task.toObject());
  if (task.dueDate && task.dueDate < new Date()) {
    await notifyAdmins({ type: 'Task Overdue', title: 'Task created overdue', message: `${task.title} is already past its due date.`, entity: 'Task', entityId: String(task._id), settingKey: 'taskOverdue' });
  }
  created(res, task, 'Task created successfully');
}));

tasksRouter.put('/:id', authorize('tasks.write'), authorizeAny('tasks.complete', 'tasks.write'), validate(taskSchema.partial()), asyncHandler(async (req, res) => {
  const task = await Task.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'tasks'));
  if (!task) throw ApiError.notFound('Task not found');
  const before = task.toObject();
  const updates = { ...req.body } as Record<string, unknown>;
  if ('assignedTo' in updates) updates.assignedTo = toObjectId(updates.assignedTo as string);
  if (updates.status === 'Completed' && before.status !== 'Completed') updates.completion = 100;
  Object.assign(task, updates);
  task.updatedBy = req.user?.id as never;
  await task.save();
  await recordAudit({ entity: 'Task', entityId: task.taskId, action: 'update', req, changes: diffObjects(before, task.toObject()) });
  queueSync('Tasks', task.toObject());
  ok(res, task, 'Task updated successfully');
}));

tasksRouter.delete('/:id', authorize('tasks.delete'), asyncHandler(async (req, res) => {
  const task = await Task.findOne(scoped(req, { _id: req.params.id }, 'tasks'));
  if (!task) throw ApiError.notFound('Task not found');
  task.deletedAt = new Date();
  await task.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'Task', entityId: task.taskId, action: 'delete', req });
  ok(res, { deleted: true }, 'Task deleted');
}));
