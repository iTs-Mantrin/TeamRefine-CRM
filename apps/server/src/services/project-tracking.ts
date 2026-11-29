import type { Request } from 'express';
import {
  CHANGE_REQUEST_STATUSES,
  DEFAULT_SETTINGS,
  type ChangeRequestStatus,
  type ProjectHealthDto,
  type TimeLogStatus,
  type WorkloadDto,
} from '@teamrefine/shared';
import { AdminUser } from '../models/AdminUser';
import { ChangeRequest } from '../models/ChangeRequest';
import { Milestone } from '../models/Milestone';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { TimeLog } from '../models/TimeLog';
import { ApiError } from '../utils/apiError';
import { nextId } from '../utils/idGenerator';
import { diffObjects, recordAudit } from './audit';
import { notify, notifyAdmins } from './notification';

export interface LogTimeInput {
  project: string;
  task?: string;
  user?: string;
  date: Date | string;
  hours: number;
  description: string;
  billable?: boolean;
  status?: TimeLogStatus;
  tags?: string[];
}

export interface CreateChangeRequestInput {
  project: string;
  client?: string;
  title: string;
  description: string;
  requestedBy?: string;
  impact?: string;
  estimatedCost?: number;
  estimatedDays?: number;
  status?: ChangeRequestStatus;
}

export type ChangeRequestDecision = ChangeRequestStatus | { status: ChangeRequestStatus; notes?: string };

export interface TimelineItem {
  id: string;
  type: 'task' | 'milestone' | 'timeLog' | 'changeRequest';
  title: string;
  date: string;
  status: string;
}

export async function logTime(input: LogTimeInput, req?: Request) {
  const status = input.status ?? 'Draft';
  const timeLog = await TimeLog.create({
    code: await nextId(DEFAULT_SETTINGS.idPrefixes.timeLog),
    project: String(input.project),
    task: input.task ? String(input.task) : undefined,
    user: String(input.user ?? req?.user?.id ?? ''),
    date: input.date instanceof Date ? input.date : new Date(input.date),
    hours: Number(input.hours),
    description: input.description,
    billable: input.billable ?? true,
    status,
    tags: input.tags ?? [],
    createdBy: req?.user?.id,
  });

  await recordAudit({ entity: 'TimeLog', entityId: timeLog.code, action: 'create', req });

  if (status === 'Submitted') {
    await notifyAdmins({
      type: 'Time Log Submitted',
      title: 'Time log submitted',
      message: `${req?.user?.name ?? 'A team member'} submitted ${timeLog.hours} hours: ${timeLog.description}.`,
      entity: 'TimeLog',
      entityId: String(timeLog._id),
      link: '/time-logs',
      settingKey: 'timeLogSubmitted',
    });
  }

  return timeLog;
}

export async function approveTimeLog(id: string, req?: Request) {
  const timeLog = await TimeLog.findOne({ _id: id, deletedAt: null });
  if (!timeLog) throw ApiError.notFound('Time log not found');

  const before = timeLog.toObject();
  timeLog.status = 'Approved';
  timeLog.approvedAt = new Date();
  timeLog.approvedBy = req?.user?.id as never;
  timeLog.updatedBy = req?.user?.id as never;
  await timeLog.save();

  await recordAudit({
    entity: 'TimeLog',
    entityId: timeLog.code,
    action: 'approve',
    req,
    changes: diffObjects(before, timeLog.toObject()),
  });

  return timeLog;
}

export async function createChangeRequest(input: CreateChangeRequestInput, req?: Request) {
  const changeRequest = await ChangeRequest.create({
    code: await nextId(DEFAULT_SETTINGS.idPrefixes.changeRequest),
    project: String(input.project),
    client: input.client ? String(input.client) : undefined,
    title: input.title,
    description: input.description,
    requestedBy: input.requestedBy ? String(input.requestedBy) : undefined,
    impact: input.impact,
    estimatedCost: input.estimatedCost ?? 0,
    estimatedDays: input.estimatedDays ?? 0,
    status: input.status ?? 'Pending',
    createdBy: req?.user?.id,
  });

  await recordAudit({ entity: 'ChangeRequest', entityId: changeRequest.code, action: 'create', req });
  await notifyAdmins({
    type: 'Change Request Created',
    title: 'New change request',
    message: `${changeRequest.title} was requested for a project.`,
    entity: 'ChangeRequest',
    entityId: String(changeRequest._id),
    link: '/change-requests',
    settingKey: 'changeRequestCreated',
  });

  return changeRequest;
}

export async function decideChangeRequest(id: string, decision: ChangeRequestDecision, req?: Request) {
  const status = typeof decision === 'string' ? decision : decision.status;
  if (!CHANGE_REQUEST_STATUSES.includes(status)) throw ApiError.badRequest('Invalid change request decision');

  const notes = typeof decision === 'string' ? undefined : decision.notes;
  const changeRequest = await ChangeRequest.findOne({ _id: id, deletedAt: null });
  if (!changeRequest) throw ApiError.notFound('Change request not found');

  const before = changeRequest.toObject();
  changeRequest.status = status;
  changeRequest.decidedAt = new Date();
  changeRequest.decidedBy = req?.user?.id as never;
  if (notes !== undefined) changeRequest.decisionNotes = notes;
  changeRequest.updatedBy = req?.user?.id as never;
  await changeRequest.save();

  const action = status === 'Approved' ? 'approve' : status === 'Rejected' ? 'reject' : 'update';
  await recordAudit({
    entity: 'ChangeRequest',
    entityId: changeRequest.code,
    action,
    req,
    changes: diffObjects(before, changeRequest.toObject()),
  });

  if (changeRequest.client) {
    await notify({
      audience: 'client',
      type: 'Change Request Decision',
      title: `Change request ${status}`,
      message: `Your change request "${changeRequest.title}" is now ${status}.${notes ? ` ${notes}` : ''}`,
      entity: 'ChangeRequest',
      entityId: String(changeRequest._id),
      clientId: String(changeRequest.client),
      link: '/portal',
    });
  }

  return changeRequest;
}

export async function projectHealth(projectId: string): Promise<ProjectHealthDto> {
  const project = await Project.findOne({ _id: projectId, deletedAt: null }).lean();
  if (!project) throw ApiError.notFound('Project not found');

  const now = new Date();
  const [tasks, pendingChangeRequests, timeLogs] = await Promise.all([
    Task.find({ project: projectId, deletedAt: null }).select('dueDate status estimatedHours').lean(),
    ChangeRequest.countDocuments({ project: projectId, status: 'Pending', deletedAt: null }),
    TimeLog.find({ project: projectId, deletedAt: null }).select('hours').lean(),
  ]);

  const reasons: string[] = [];
  let score = 100;

  const progress = Number(project.progress || 0);
  if (progress < 50) {
    score -= 15;
    reasons.push(`Project progress is only ${progress}%`);
  }

  const deadline = project.expectedDeadline ? new Date(project.expectedDeadline) : undefined;
  const completedAt = project.completedDate ? new Date(project.completedDate) : now;
  if (deadline && completedAt > deadline) {
    score -= 20;
    reasons.push('Project deadline has passed');
  }

  const overdueTasks = tasks.filter((task) => task.dueDate && new Date(task.dueDate) < now && task.status !== 'Completed').length;
  if (overdueTasks) {
    score -= Math.min(25, overdueTasks * 5);
    reasons.push(`${overdueTasks} overdue task${overdueTasks === 1 ? '' : 's'}`);
  }

  if (pendingChangeRequests) {
    score -= Math.min(15, pendingChangeRequests * 5);
    reasons.push(`${pendingChangeRequests} pending change request${pendingChangeRequests === 1 ? '' : 's'}`);
  }

  const budget = Number(project.budget || 0);
  const amountPaid = Number(project.amountPaid || 0);
  if (budget > 0 && amountPaid > budget) {
    score -= 15;
    reasons.push('Project spend exceeds budget');
  }

  const estimatedHours = tasks.reduce((sum, task) => sum + Number(task.estimatedHours || 0), 0);
  const loggedHours = timeLogs.reduce((sum, entry) => sum + Number(entry.hours || 0), 0);
  if (estimatedHours > 0 && loggedHours > estimatedHours * 1.1) {
    score -= 10;
    reasons.push(`Logged hours (${loggedHours}) exceed estimated hours (${estimatedHours})`);
  }

  score = Math.max(0, Math.min(100, score));
  const level = score >= 75 ? 'healthy' : score >= 50 ? 'warning' : 'critical';

  return {
    projectId: String(project._id),
    name: project.name,
    score,
    level,
    reasons,
  };
}

export async function workload(userId?: string): Promise<WorkloadDto[]> {
  const members = await AdminUser.find({
    isActive: true,
    deletedAt: null,
    ...(userId ? { _id: userId } : {}),
  })
    .select('name')
    .lean();
  if (!members.length) return [];

  const memberIds = members.map((member) => member._id);
  const [tasks, timeLogs] = await Promise.all([
    Task.find({ deletedAt: null, assignedTo: { $in: memberIds }, status: { $ne: 'Completed' } })
      .select('assignedTo estimatedHours')
      .lean(),
    TimeLog.find({ deletedAt: null, user: { $in: memberIds } }).select('user hours').lean(),
  ]);

  const capacityHours = 160;
  return members.map((member) => {
    const assignedTasks = tasks.filter((task) => String(task.assignedTo) === String(member._id));
    const estimatedHours = assignedTasks.reduce((sum, task) => sum + Number(task.estimatedHours || 0), 0);
    const loggedHours = timeLogs
      .filter((entry) => String(entry.user) === String(member._id))
      .reduce((sum, entry) => sum + Number(entry.hours || 0), 0);

    return {
      userId: String(member._id),
      name: member.name,
      activeTasks: assignedTasks.length,
      estimatedHours,
      loggedHours,
      capacityHours,
      utilization: capacityHours ? Math.round((loggedHours / capacityHours) * 100) : 0,
    };
  });
}

export async function projectTimeline(projectId: string): Promise<TimelineItem[]> {
  const project = await Project.findOne({ _id: projectId, deletedAt: null }).select('_id').lean();
  if (!project) throw ApiError.notFound('Project not found');

  const [tasks, milestones, timeLogs, changeRequests] = await Promise.all([
    Task.find({ project: projectId, deletedAt: null }).select('title status dueDate startDate createdAt').lean(),
    Milestone.find({ project: projectId, deletedAt: null }).select('name status dueDate createdAt').lean(),
    TimeLog.find({ project: projectId, deletedAt: null }).select('description status date').lean(),
    ChangeRequest.find({ project: projectId, deletedAt: null }).select('title status createdAt').lean(),
  ]);

  const items: TimelineItem[] = [];

  for (const task of tasks) {
    items.push({
      id: String(task._id),
      type: 'task',
      title: task.title,
      date: new Date(task.dueDate ?? task.startDate ?? task.createdAt).toISOString(),
      status: task.status,
    });
  }

  for (const milestone of milestones) {
    items.push({
      id: String(milestone._id),
      type: 'milestone',
      title: milestone.name,
      date: new Date(milestone.dueDate ?? milestone.createdAt).toISOString(),
      status: milestone.status,
    });
  }

  for (const timeLog of timeLogs) {
    items.push({
      id: String(timeLog._id),
      type: 'timeLog',
      title: timeLog.description,
      date: new Date(timeLog.date).toISOString(),
      status: timeLog.status,
    });
  }

  for (const changeRequest of changeRequests) {
    items.push({
      id: String(changeRequest._id),
      type: 'changeRequest',
      title: changeRequest.title,
      date: new Date(changeRequest.createdAt).toISOString(),
      status: changeRequest.status,
    });
  }

  return items.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}
