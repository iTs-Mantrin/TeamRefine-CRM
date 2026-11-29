import { DEFAULT_SETTINGS } from '@teamrefine/shared';
import { logger } from '../config/logger';
import { AdminUser } from '../models/AdminUser';
import { AutomationRule, type IAutomationRuleAction } from '../models/AutomationRule';
import { Client } from '../models/Client';
import { FollowUp } from '../models/FollowUp';
import { Invoice } from '../models/Invoice';
import { Lead } from '../models/Lead';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { ApiError } from '../utils/apiError';
import { nextId } from '../utils/idGenerator';
import { toObjectId } from '../utils/query';
import { recordAudit } from './audit';
import { notify, notifyAdmins, notifyClient } from './notification';

const DAY_MS = 24 * 60 * 60 * 1000;

const STAGE_TASK_TITLES: Record<string, string[]> = {
  Qualified: ['Schedule discovery call', 'Prepare proposal outline', 'Share capability deck'],
  'Proposal Sent': ['Follow up on proposal', 'Clarify client questions', 'Prepare negotiation notes'],
  Won: ['Create client record', 'Plan project kickoff', 'Send welcome pack'],
  'In Progress': ['Confirm scope with client', 'Set up project milestones', 'Assign delivery team'],
};

export interface LeadScoreResult {
  score: number;
  reasons: string[];
}

export interface SlaAlert {
  type: 'lead' | 'task' | 'invoice';
  id: string;
  title: string;
  status?: string;
  dueDate: Date;
  daysOverdue: number;
}

export interface AutomationRunResult {
  event: string;
  matched: number;
  executed: number;
  results: { ruleId: string; action: string; result: unknown }[];
  errors: { ruleId?: string; action?: string; error: string }[];
}

function getPath(payload: Record<string, any>, path: string): unknown {
  return path.split('.').reduce<unknown>((current, part) => {
    if (current && typeof current === 'object') return (current as Record<string, unknown>)[part];
    return undefined;
  }, payload);
}

function isEqual(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true;
  if (actual == null || expected == null) return false;
  if (typeof actual === 'object' || typeof expected === 'object') {
    try {
      return JSON.stringify(actual) === JSON.stringify(expected);
    } catch {
      return false;
    }
  }
  return String(actual) === String(expected);
}

export function matchesConditions(conditions: unknown, payload: Record<string, any>): boolean {
  if (!conditions || typeof conditions !== 'object' || Array.isArray(conditions)) return true;
  return Object.entries(conditions as Record<string, unknown>).every(([path, expected]) => {
    const actual = getPath(payload, path);
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      const operator = expected as Record<string, unknown>;
      if ('contains' in operator || '$contains' in operator) {
        const needle = String(operator.contains ?? operator.$contains ?? '').toLowerCase();
        if (Array.isArray(actual)) return actual.some((value) => String(value).toLowerCase().includes(needle));
        return String(actual ?? '').toLowerCase().includes(needle);
      }
      if ('equals' in operator || '$eq' in operator) return isEqual(actual, operator.equals ?? operator.$eq);
      if ('notEquals' in operator || '$ne' in operator) return !isEqual(actual, operator.notEquals ?? operator.$ne);
    }
    if (Array.isArray(expected)) return expected.some((item) => isEqual(actual, item));
    return isEqual(actual, expected);
  });
}

export async function findMatchingRules(event: string, payload: Record<string, any> = {}) {
  const rules = await AutomationRule.find({ deletedAt: null, isActive: true, trigger: event })
    .sort({ priority: -1, createdAt: 1 })
    .lean();
  return rules.filter((rule) => matchesConditions(rule.conditions, payload));
}

function parseActionValue(value?: string): Record<string, any> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    return { message: value };
  } catch {
    return { message: value };
  }
}

function objectIdFrom(value: unknown) {
  return toObjectId(String(value ?? ''));
}

async function executeCreateTask(payload: Record<string, any>, action: IAutomationRuleAction, req?: any) {
  const projectId = objectIdFrom(payload.projectId ?? payload.project);
  if (!projectId) {
    logger.warn('Automation createTask skipped: missing or invalid projectId');
    return undefined;
  }
  const title = String(action.value || payload.title || 'Automation task').slice(0, 160);
  const task = await Task.create({
    taskId: await nextId(DEFAULT_SETTINGS.idPrefixes.task),
    title,
    project: projectId,
    description: payload.description ? String(payload.description) : undefined,
    dueDate: payload.dueDate ? new Date(payload.dueDate) : undefined,
    priority: payload.priority ?? 'Medium',
    assignedTo: objectIdFrom(payload.assigneeId),
  });
  await recordAudit({ entity: 'Task', entityId: task.taskId, action: 'create', req, changes: [{ field: 'source', current: 'automation' }] });
  return String(task._id);
}

async function executeCreateFollowUp(payload: Record<string, any>, action: IAutomationRuleAction, req?: any) {
  const leadId = objectIdFrom(payload.leadId ?? payload.lead);
  if (!leadId) {
    logger.warn('Automation createFollowUp skipped: missing or invalid leadId');
    return undefined;
  }
  const title = String(action.value || payload.title || 'Automated follow-up');
  const followUp = await FollowUp.create({
    followUpId: await nextId(DEFAULT_SETTINGS.idPrefixes.followup),
    lead: leadId,
    type: 'Phone call',
    dueDate: payload.dueDate ? new Date(payload.dueDate) : new Date(Date.now() + DAY_MS),
    notes: title,
    priority: payload.priority ?? 'Medium',
    assignedTo: objectIdFrom(payload.assigneeId),
  });
  await recordAudit({ entity: 'FollowUp', entityId: followUp.followUpId, action: 'create', req, changes: [{ field: 'source', current: 'automation' }] });
  return String(followUp._id);
}

async function executeAssignLead(payload: Record<string, any>, req?: any) {
  const leadId = objectIdFrom(payload.leadId ?? payload.lead);
  const assigneeId = objectIdFrom(payload.assigneeId ?? payload.assignee);
  if (!leadId || !assigneeId) {
    logger.warn('Automation assignLead skipped: missing or invalid leadId/assigneeId');
    return undefined;
  }
  const lead = await Lead.findOne({ _id: leadId, deletedAt: null });
  if (!lead) {
    logger.warn('Automation assignLead skipped: lead not found', { leadId });
    return undefined;
  }
  const previous = lead.assignedTo ? String(lead.assignedTo) : undefined;
  lead.assignedTo = assigneeId as never;
  if (req?.user?.id) lead.updatedBy = req.user.id as never;
  await lead.save();
  await recordAudit({
    entity: 'Lead', entityId: lead.leadId, action: 'update', req,
    changes: [{ field: 'assignedTo', previous, current: assigneeId }],
  });
  return assigneeId;
}

async function executeSetPriority(payload: Record<string, any>, action: IAutomationRuleAction, req?: any) {
  const entity = String(payload.entity ?? '').toLowerCase();
  const id = objectIdFrom(payload.id ?? payload.entityId);
  const priority = String(action.value || payload.priority || 'Medium');
  if (!id) {
    logger.warn('Automation setPriority skipped: missing or invalid entity id');
    return undefined;
  }
  const set = { priority, ...(req?.user?.id ? { updatedBy: req.user.id } : {}) };
  if (entity === 'lead') await Lead.updateOne({ _id: id, deletedAt: null }, { $set: set } as never);
  else if (entity === 'task') await Task.updateOne({ _id: id, deletedAt: null }, { $set: set } as never);
  else if (entity === 'project') await Project.updateOne({ _id: id, deletedAt: null }, { $set: set } as never);
  else {
    logger.warn('Automation setPriority skipped: unsupported entity', { entity });
    return undefined;
  }
  await recordAudit({ entity: 'AutomationRule', entityId: `${entity}:${id}`, action: 'update', req, changes: [{ field: 'priority', current: priority }] });
  return priority;
}

async function executeAddTag(payload: Record<string, any>, action: IAutomationRuleAction, req?: any) {
  const entity = String(payload.entity ?? '').toLowerCase();
  const id = objectIdFrom(payload.id ?? payload.entityId);
  const tag = String(action.value || payload.tag || '').trim();
  if (!id || !tag) {
    logger.warn('Automation addTag skipped: missing entity id or tag');
    return undefined;
  }
  if (entity === 'lead') await Lead.updateOne({ _id: id, deletedAt: null }, { $addToSet: { tags: tag } } as never);
  else if (entity === 'client') await Client.updateOne({ _id: id, deletedAt: null }, { $addToSet: { tags: tag } } as never);
  else {
    logger.warn('Automation addTag skipped: unsupported entity', { entity });
    return undefined;
  }
  await recordAudit({ entity: 'AutomationRule', entityId: `${entity}:${id}`, action: 'update', req, changes: [{ field: 'tags', current: tag }] });
  return tag;
}

async function executeNotifyAdmins(payload: Record<string, any>, action: IAutomationRuleAction) {
  const options = parseActionValue(action.value);
  const title = String(options.title ?? payload.title ?? 'Automation alert');
  const message = String(options.message ?? payload.message ?? title);
  const entityId = options.entityId ?? payload.id ?? payload.leadId ?? payload.projectId;
  await notifyAdmins({
    type: 'Automation',
    title,
    message,
    entity: options.entity ?? payload.entity,
    entityId: entityId == null ? undefined : String(entityId),
    link: options.link,
    settingKey: options.settingKey,
  });
  return true;
}

async function executeNotifyClient(payload: Record<string, any>, action: IAutomationRuleAction) {
  const options = parseActionValue(action.value);
  const title = String(options.title ?? payload.title ?? 'Client update');
  const message = String(options.message ?? payload.message ?? title);
  const clientId = options.clientId ?? payload.clientId;
  const portalAccessId = options.portalAccessId ?? payload.portalAccessId;
  await notifyClient({
    type: 'Automation',
    title,
    message,
    entity: options.entity ?? payload.entity,
    entityId: options.entityId ?? payload.id,
    link: options.link,
    clientId: clientId == null ? undefined : String(clientId),
    portalAccessId: portalAccessId == null ? undefined : String(portalAccessId),
  });
  return true;
}

async function executeAction(action: IAutomationRuleAction, payload: Record<string, any>, req?: any): Promise<unknown> {
  switch (action.type) {
    case 'createTask': return executeCreateTask(payload, action, req);
    case 'createFollowUp': return executeCreateFollowUp(payload, action, req);
    case 'assignLead': return executeAssignLead(payload, req);
    case 'setPriority': return executeSetPriority(payload, action, req);
    case 'addTag': return executeAddTag(payload, action, req);
    case 'notifyAdmins': return executeNotifyAdmins(payload, action);
    case 'notifyClient': return executeNotifyClient(payload, action);
    default:
      logger.warn('Automation action skipped: unknown type', { type: action.type });
      return undefined;
  }
}

export async function runAutomations(
  event: string,
  payload: Record<string, any> = {},
  req?: any,
): Promise<AutomationRunResult> {
  const result: AutomationRunResult = { event, matched: 0, executed: 0, results: [], errors: [] };
  try {
    const rules = await findMatchingRules(event, payload);
    result.matched = rules.length;
    for (const rule of rules) {
      const ruleId = String(rule._id);
      try {
        for (const action of rule.actions ?? []) {
          try {
            const actionResult = await executeAction(action, payload, req);
            if (actionResult !== undefined) result.results.push({ ruleId, action: String(action.type), result: actionResult });
          } catch (error) {
            const message = String(error);
            logger.error('Automation action failed', { ruleId, action: action.type, error: message });
            result.errors.push({ ruleId, action: String(action.type), error: message });
          }
        }
        await AutomationRule.updateOne(
          { _id: rule._id },
          { $set: { lastRunAt: new Date() }, $inc: { runCount: 1 } } as never,
        );
        await recordAudit({
          entity: 'AutomationRule', entityId: ruleId, action: 'update', req,
          changes: [{ field: 'lastRunAt', current: new Date().toISOString() }],
        });
        result.executed += 1;
      } catch (error) {
        const message = String(error);
        logger.error('Automation rule failed', { ruleId, error: message });
        result.errors.push({ ruleId, error: message });
      }
    }
  } catch (error) {
    logger.error('Automation run failed', { event, error: String(error) });
    result.errors.push({ error: String(error) });
  }
  return result;
}

function parseBudget(value: unknown): number {
  const text = String(value ?? '');
  const match = text.match(/\d[\d,.]*/);
  if (!match) return 0;
  let amount = Number(match[0].replace(/,/g, '')) || 0;
  if (/lakh|\bL\b/i.test(text)) amount *= 100000;
  else if (/\bK\b/i.test(text)) amount *= 1000;
  return amount;
}

export function evaluateLeadScore(lead: Record<string, any>): LeadScoreResult {
  let score = 10;
  const reasons: string[] = [];

  const sourceScores: Record<string, number> = {
    Referral: 20, Website: 12, LinkedIn: 10, WhatsApp: 8,
    Email: 8, Facebook: 5, Instagram: 5, 'Cold outreach': 2, Other: 0,
  };
  const source = String(lead.source ?? '');
  const sourcePoints = sourceScores[source] ?? 0;
  if (sourcePoints) {
    score += sourcePoints;
    reasons.push(`Source: ${source || 'unspecified'} (+${sourcePoints})`);
  } else {
    reasons.push('Source is missing or low value');
  }

  const budget = parseBudget(lead.budgetRange);
  const budgetPoints = budget >= 1000000 ? 20 : budget >= 500000 ? 15 : budget >= 100000 ? 10 : budget > 0 ? 5 : 0;
  if (budgetPoints) {
    score += budgetPoints;
    reasons.push(`Budget range provided (+${budgetPoints})`);
  } else {
    reasons.push('No usable budget range provided');
  }

  if (lead.email) {
    score += 10;
    reasons.push('Email provided (+10)');
  } else {
    reasons.push('Email missing');
  }
  if (lead.phone) {
    score += 10;
    reasons.push('Phone provided (+10)');
  } else {
    reasons.push('Phone missing');
  }

  const statusScores: Record<string, number> = {
    Won: 20, Negotiation: 18, 'Proposal Sent': 15, 'Meeting Scheduled': 12,
    'Requirement Received': 10, Responded: 8, 'Follow-up': 6, Contacted: 5, New: 2, Lost: -25,
  };
  const status = String(lead.status ?? '');
  const statusPoints = statusScores[status] ?? 0;
  score += statusPoints;
  reasons.push(statusPoints ? `Status: ${status} (${statusPoints > 0 ? '+' : ''}${statusPoints})` : `Status: ${status || 'unspecified'} (0)`);

  return { score: Math.max(0, Math.min(100, score)), reasons };
}

export async function applyLeadAssignment(leadId: string, req?: any) {
  const id = objectIdFrom(leadId);
  if (!id) throw ApiError.badRequest('Invalid lead id');
  const lead = await Lead.findOne({ _id: id, deletedAt: null });
  if (!lead) throw ApiError.notFound('Lead not found');

  let members = await AdminUser.find({ isActive: true, deletedAt: null, role: 'Team Member' })
    .select('_id name role')
    .lean();
  if (!members.length) {
    members = await AdminUser.find({ isActive: true, deletedAt: null }).select('_id name role').lean();
  }
  if (!members.length) throw ApiError.badRequest('No active team member available for assignment');

  const counts = await Promise.all(members.map((member) => Lead.countDocuments({
    assignedTo: member._id,
    deletedAt: null,
    status: { $nin: ['Won', 'Lost'] },
  })));
  let selected = 0;
  for (let index = 1; index < counts.length; index += 1) {
    if (counts[index] < counts[selected]
      || (counts[index] === counts[selected]
        && String(members[index].name).localeCompare(String(members[selected].name)) < 0)) {
      selected = index;
    }
  }
  const member = members[selected];
  const previous = lead.assignedTo ? String(lead.assignedTo) : undefined;
  lead.assignedTo = member._id as never;
  if (req?.user?.id) lead.updatedBy = req.user.id as never;
  await lead.save();
  await recordAudit({
    entity: 'Lead', entityId: lead.leadId, action: 'update', req,
    changes: [{ field: 'assignedTo', previous, current: String(member._id) }],
  });
  await notify({
    type: 'New Lead',
    title: 'Lead assigned to you',
    message: `${lead.fullName} has been assigned to you.`,
    recipientId: String(member._id),
    entity: 'Lead',
    entityId: String(lead._id),
  });
  return lead;
}

function overdueDays(dueDate: Date | undefined, now: Date): number {
  if (!dueDate) return 0;
  return Math.max(1, Math.ceil((now.getTime() - new Date(dueDate).getTime()) / DAY_MS));
}

export async function slaAlerts(): Promise<{ leads: SlaAlert[]; tasks: SlaAlert[]; invoices: SlaAlert[]; total: number }> {
  const now = new Date();
  const [leads, tasks, invoices] = await Promise.all([
    Lead.find({ deletedAt: null, nextFollowUpDate: { $lt: now }, status: { $nin: ['Won', 'Lost'] } })
      .select('leadId fullName status nextFollowUpDate')
      .lean(),
    Task.find({ deletedAt: null, dueDate: { $lt: now }, status: { $ne: 'Completed' } })
      .select('taskId title status dueDate')
      .lean(),
    Invoice.find({ deletedAt: null, dueDate: { $lt: now }, status: { $nin: ['Paid', 'Cancelled'] } })
      .select('code status dueDate')
      .lean(),
  ]);
  const leadAlerts: SlaAlert[] = leads.map((lead) => ({
    type: 'lead',
    id: String(lead._id),
    title: `${lead.leadId} - ${lead.fullName}`,
    status: lead.status,
    dueDate: lead.nextFollowUpDate as Date,
    daysOverdue: overdueDays(lead.nextFollowUpDate, now),
  }));
  const taskAlerts: SlaAlert[] = tasks.map((task) => ({
    type: 'task',
    id: String(task._id),
    title: `${task.taskId} - ${task.title}`,
    status: task.status,
    dueDate: task.dueDate as Date,
    daysOverdue: overdueDays(task.dueDate, now),
  }));
  const invoiceAlerts: SlaAlert[] = invoices.map((invoice) => ({
    type: 'invoice',
    id: String(invoice._id),
    title: invoice.code,
    status: invoice.status,
    dueDate: invoice.dueDate as Date,
    daysOverdue: overdueDays(invoice.dueDate, now),
  }));
  return {
    leads: leadAlerts,
    tasks: taskAlerts,
    invoices: invoiceAlerts,
    total: leadAlerts.length + taskAlerts.length + invoiceAlerts.length,
  };
}

async function resolveStageProjectId(stage: string, entityId: string): Promise<string> {
  if (stage === 'In Progress') return entityId;
  const lead = await Lead.findOne({ _id: entityId, deletedAt: null }).select('convertedToClient').lean();
  if (lead?.convertedToClient) {
    const project = await Project.findOne({ client: lead.convertedToClient, deletedAt: null })
      .select('_id')
      .sort({ createdAt: -1 })
      .lean();
    if (project) return String(project._id);
  }
  return entityId;
}

export async function stageTasks(stage: string, entityId: string) {
  const titles = STAGE_TASK_TITLES[stage];
  if (!titles) throw ApiError.badRequest(`No default task template for stage: ${stage}`);
  const id = objectIdFrom(entityId);
  if (!id) throw ApiError.badRequest('Invalid entity id');

  const projectId = await resolveStageProjectId(stage, id);
  const existing = await Task.find({ project: projectId, title: { $in: titles }, deletedAt: null })
    .select('title')
    .lean();
  const existingTitles = new Set(existing.map((task) => task.title));
  const missing = titles.filter((title) => !existingTitles.has(title));
  const created: unknown[] = [];
  for (const title of missing) {
    created.push(await Task.create({
      taskId: await nextId(DEFAULT_SETTINGS.idPrefixes.task),
      title,
      project: projectId,
      status: 'To Do',
      priority: 'Medium',
      description: `Stage: ${stage}`,
    }));
  }
  if (created.length) {
    await recordAudit({
      entity: 'Task',
      entityId: projectId,
      action: 'create',
      changes: [{ field: 'stageTasks', current: missing }],
    });
  }
  return created;
}
