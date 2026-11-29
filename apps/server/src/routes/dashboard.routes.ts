import { Router, type Request } from 'express';
import { Lead } from '../models/Lead';
import { Client } from '../models/Client';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { FollowUp } from '../models/FollowUp';
import { Payment } from '../models/Payment';
import { Activity } from '../models/Activity';
import { PortalAccess } from '../models/PortalAccess';
import { Invoice } from '../models/Invoice';
import { Expense } from '../models/Expense';
import { ChangeRequest } from '../models/ChangeRequest';
import { TimeLog } from '../models/TimeLog';
import {
  LEAD_SOURCES,
  PROJECT_STATUSES,
  type ProjectHealthDto,
  type WorkflowItemDto,
} from '@teamrefine/shared';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { projectHealth, workload } from '../services/project-tracking';
import { dataScopeFilter } from '../services/rbac';

export const dashboardRouter = Router();
dashboardRouter.use(protect, authorize('reports.read'), authorizeAny('reports.view', 'reports.read'));

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

const range = (value: unknown, fallback: Date) => (value ? new Date(String(value)) : fallback);
const round = (value: number): number => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const PRIORITY_WEIGHT: Record<string, number> = { Low: 0, Medium: 1, High: 2, Urgent: 3 };
const priorityWeight = (value?: string) => PRIORITY_WEIGHT[value ?? ''] ?? 1;
const iso = (value: unknown): string | undefined => {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};
const ownerName = (value: unknown): string | undefined => {
  if (!value) return undefined;
  if (Array.isArray(value)) return value.map(ownerName).filter(Boolean).join(', ') || undefined;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.name === 'string') return record.name;
    if (typeof record.fullName === 'string') return record.fullName;
    return undefined;
  }
  return String(value);
};
const dueTime = (value?: string) => {
  if (!value) return Number.POSITIVE_INFINITY;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
};
const normalizeHealth = (health: ProjectHealthDto): ProjectHealthDto => ({
  projectId: String(health?.projectId ?? ''),
  name: String(health?.name ?? 'Unnamed project'),
  score: Number.isFinite(Number(health?.score)) ? Number(health.score) : 0,
  level: (['healthy', 'warning', 'critical'].includes(String(health?.level)) ? health.level : 'warning') as ProjectHealthDto['level'],
  reasons: Array.isArray(health?.reasons) ? health.reasons.map((reason) => String(reason)) : [],
});

dashboardRouter.get('/', asyncHandler(async (req, res) => {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const soon = new Date(now.getTime() + 7 * 86_400_000);
  const staleBefore = new Date(now.getTime() - 2 * 86_400_000);
  const from = range(req.query.from, new Date(now.getFullYear(), 0, 1));
  const to = range(req.query.to, now);

  const [
    totalLeads, newLeadsThisMonth, totalClients, activeClients, activeProjects, completedProjects,
    pendingPayments, confirmedPayments, overdueTasks, upcomingFollowUps, recentLeads, recentActivities,
    attentionProjects, overdueFollowUps, recentPayments, allLeads, allProjects, allTasks, allPayments, openPortals,
    staleLeads, workflowTasks, dueFollowUps, workflowInvoices, pendingChangeRequests, submittedTimeLogs,
    financeInvoices, financeExpenses,
  ] = await Promise.all([
    Lead.countDocuments(scoped(req, { deletedAt: null }, 'leads')),
    Lead.countDocuments(scoped(req, { deletedAt: null, createdAt: { $gte: monthStart } }, 'leads')),
    Client.countDocuments(scoped(req, { deletedAt: null }, 'clients')),
    Client.countDocuments(scoped(req, { deletedAt: null, status: 'Active' }, 'clients')),
    Project.countDocuments(scoped(req, { deletedAt: null, archived: false, status: { $nin: ['Completed', 'Cancelled'] } }, 'projects')),
    Project.countDocuments(scoped(req, { deletedAt: null, status: 'Completed' }, 'projects')),
    Payment.countDocuments(scoped(req, { deletedAt: null, confirmed: false }, 'payments')),
    Payment.find(scoped(req, { deletedAt: null, confirmed: true, date: { $gte: from, $lte: to } }, 'payments')).select('amount date').lean(),
    Task.countDocuments(scoped(req, { deletedAt: null, dueDate: { $lt: now }, status: { $ne: 'Completed' } }, 'tasks')),
    FollowUp.find(scoped(req, { deletedAt: null, status: 'Pending', dueDate: { $gte: now, $lte: new Date(now.getTime() + 7 * 86400000) } }, 'followups'))
      .sort({ dueDate: 1 }).limit(8).populate('lead', 'fullName').populate('client', 'name').lean(),
    Lead.find(scoped(req, { deletedAt: null }, 'leads')).sort({ createdAt: -1 }).limit(8).select('leadId fullName company status source createdAt').lean(),
    Activity.find(scoped(req, { deletedAt: null }, 'activities')).sort({ date: -1 }).limit(10).select('type summary date performedBy').populate('performedBy', 'name').lean(),
    Project.find(scoped(req, { deletedAt: null, archived: false, status: { $in: ['On Hold', 'Client Review', 'Revision'] } }, 'projects')).limit(8).select('projectId name status progress expectedDeadline').populate('client', 'name').lean(),
    FollowUp.find(scoped(req, { deletedAt: null, status: 'Pending', dueDate: { $lt: now } }, 'followups')).sort({ dueDate: 1 }).limit(8).populate('lead', 'fullName').populate('client', 'name').lean(),
    Payment.find(scoped(req, { deletedAt: null }, 'payments')).sort({ date: -1 }).limit(8).select('paymentId amount date status confirmed').populate('client', 'name').lean(),
    Lead.find(scoped(req, { deletedAt: null, createdAt: { $gte: from, $lte: to } }, 'leads')).select('status source createdAt').lean(),
    Project.find(scoped(req, { deletedAt: null, archived: false }, 'projects')).select('status type progress expectedDeadline budget').lean(),
    Task.find(scoped(req, { deletedAt: null }, 'tasks')).select('status dueDate').lean(),
    Payment.find(scoped(req, { deletedAt: null, confirmed: true }, 'payments')).select('amount date').lean(),
    PortalAccess.countDocuments(scoped(req, { isActive: true, deletedAt: null }, 'portal')),
    Lead.find(scoped(req, { deletedAt: null, status: { $in: ['New', 'Qualified'] }, createdAt: { $lt: staleBefore } }, 'leads'))
      .select('leadId fullName priority status createdAt assignedTo')
      .populate('assignedTo', 'name').lean(),
    Task.find(scoped(req, {
      deletedAt: null,
      $or: [
        { dueDate: { $lt: now }, status: { $ne: 'Completed' } },
        { status: 'In Progress', dueDate: { $gte: now, $lte: soon } },
      ],
    }, 'tasks'))
      .select('taskId title priority status dueDate assignedTo')
      .populate('assignedTo', 'name').lean(),
    FollowUp.find(scoped(req, { deletedAt: null, status: 'Pending', dueDate: { $lte: dayEnd } }, 'followups'))
      .select('followUpId type priority status dueDate assignedTo lead client')
      .populate('lead', 'fullName').populate('client', 'name').populate('assignedTo', 'name').lean(),
    Invoice.find(scoped(req, {
      deletedAt: null,
      status: { $nin: ['Paid', 'Cancelled'] },
      'totals.balance': { $gt: 0 },
      dueDate: { $lte: soon },
    }, 'invoices'))
      .select('code status dueDate client')
      .populate('client', 'name').lean(),
    ChangeRequest.find(scoped(req, { deletedAt: null, status: 'Pending' }, 'changeRequests'))
      .select('code title status createdAt requestedBy')
      .populate('requestedBy', 'name').lean(),
    TimeLog.find(scoped(req, { deletedAt: null, status: 'Submitted' }, 'timeLogs'))
      .select('code description status date user')
      .populate('user', 'name').lean(),
    Invoice.find(scoped(req, { deletedAt: null, status: { $nin: ['Paid', 'Cancelled'] } }, 'invoices'))
      .select('dueDate totals').lean(),
    Expense.find(scoped(req, { deletedAt: null, status: { $in: ['Approved', 'Reimbursed'] } }, 'expenses'))
      .select('amount').lean(),
  ]);

  const monthKeys: string[] = [];
  const cursor = new Date(from.getFullYear(), from.getMonth(), 1);
  while (cursor <= to && monthKeys.length < 12) {
    monthKeys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
    cursor.setMonth(cursor.getMonth() + 1);
  }
  const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const revenueByMonth = monthKeys.map((key) => ({
    month: key,
    revenue: allPayments.filter((p) => keyOf(new Date(p.date)) === key).reduce((sum, p) => sum + Number(p.amount || 0), 0),
  }));
  const leadsByMonth = monthKeys.map((key) => ({
    month: key,
    leads: allLeads.filter((l) => keyOf(new Date(l.createdAt)) === key).length,
  }));

  const leadsBySource = LEAD_SOURCES.map((source) => ({ name: source, value: allLeads.filter((l) => l.source === source).length })).filter((s) => s.value > 0);
  const projectsByStatus = PROJECT_STATUSES.map((status) => ({ name: status, value: allProjects.filter((p) => p.status === status).length })).filter((s) => s.value > 0);
  const overdueTasksList = await Task.find(scoped(req, { deletedAt: null, dueDate: { $lt: now }, status: { $ne: 'Completed' } }, 'tasks'))
    .sort({ dueDate: 1 }).limit(8).select('taskId title status dueDate project').populate('project', 'name').lean();

  const stats = {
    totalLeads,
    newLeadsThisMonth,
    totalClients,
    activeClients,
    activeProjects,
    completedProjects,
    pendingPayments,
    totalRevenue: confirmedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0),
    upcomingFollowUps: upcomingFollowUps.length,
    overdueTasks,
    openPortals,
  };

  const charts = {
    leadConversion: LEAD_SOURCES.map((source) => ({ name: source, value: allLeads.filter((l) => l.source === source).length })).filter((s) => s.value > 0),
    monthlyRevenue: revenueByMonth.map((m) => ({ name: m.month, value: m.revenue })),
    projectStatus: projectsByStatus,
    leadsBySource,
    projectCompletion: allProjects.slice(0, 8).map((p) => ({ name: p.status, value: Number(p.progress || 0) })),
    leadsByMonth: leadsByMonth.map((m) => ({ name: m.month, value: m.leads })),
    tasksByStatus: ['To Do', 'In Progress', 'Review', 'Completed', 'Blocked'].map((status) => ({ name: status, value: allTasks.filter((t) => t.status === status).length })),
    revenueByMonth,
  };

  const workflow: WorkflowItemDto[] = [
    ...staleLeads.map((lead) => ({
      id: String(lead._id),
      type: 'lead' as const,
      title: `${String(lead.leadId)}${lead.fullName ? ` - ${lead.fullName}` : ''}`,
      dueDate: iso(lead.createdAt),
      priority: String(lead.priority ?? 'Medium'),
      status: String(lead.status),
      href: `/app/leads/${String(lead._id)}`,
      owner: ownerName(lead.assignedTo),
    })),
    ...workflowTasks.map((task) => ({
      id: String(task._id),
      type: 'task' as const,
      title: String(task.title ?? task.taskId),
      dueDate: iso(task.dueDate),
      priority: String(task.priority ?? 'Medium'),
      status: String(task.status),
      href: `/app/tasks/${String(task._id)}`,
      owner: ownerName(task.assignedTo),
    })),
    ...dueFollowUps.map((followUp) => ({
      id: String(followUp._id),
      type: 'followUp' as const,
      title: `${String(followUp.type ?? 'Follow-up')} - ${ownerName(followUp.lead) ?? ownerName(followUp.client) ?? String(followUp.followUpId)}`,
      dueDate: iso(followUp.dueDate),
      priority: String(followUp.priority ?? 'Medium'),
      status: String(followUp.status),
      href: `/app/followups/${String(followUp._id)}`,
      owner: ownerName(followUp.assignedTo),
    })),
    ...workflowInvoices.map((invoice) => ({
      id: String(invoice._id),
      type: 'invoice' as const,
      title: `${String(invoice.code)}${ownerName(invoice.client) ? ` - ${ownerName(invoice.client)}` : ''}`,
      dueDate: iso(invoice.dueDate),
      priority: new Date(invoice.dueDate).getTime() < now.getTime() ? 'Urgent' : 'High',
      status: String(invoice.status),
      href: `/app/invoices/${String(invoice._id)}`,
      owner: ownerName(invoice.client),
    })),
    ...pendingChangeRequests.map((changeRequest) => ({
      id: String(changeRequest._id),
      type: 'changeRequest' as const,
      title: String(changeRequest.title ?? changeRequest.code),
      dueDate: iso(changeRequest.createdAt),
      priority: 'Medium',
      status: 'Pending',
      href: `/app/change-requests/${String(changeRequest._id)}`,
      owner: ownerName(changeRequest.requestedBy),
    })),
    ...submittedTimeLogs.map((timeLog) => ({
      id: String(timeLog._id),
      type: 'timeLog' as const,
      title: String(timeLog.description ?? timeLog.code),
      dueDate: iso(timeLog.date),
      priority: 'Medium',
      status: 'Submitted',
      href: `/app/time-logs/${String(timeLog._id)}`,
      owner: ownerName(timeLog.user),
    })),
  ].sort((a, b) => {
    const left = dueTime(a.dueDate);
    const right = dueTime(b.dueDate);
    return left === right ? priorityWeight(b.priority) - priorityWeight(a.priority) : left - right;
  });

  const workflowSummary = {
    needsAttention: workflow.length,
    dueToday: workflow.filter((item) => {
      const time = dueTime(item.dueDate);
      return time >= dayStart.getTime() && time < dayEnd.getTime();
    }).length,
    overdue: workflow.filter((item) => dueTime(item.dueDate) < dayStart.getTime()).length,
    awaitingApproval: submittedTimeLogs.length + pendingChangeRequests.length,
  };

  const healthResults = await Promise.all(allProjects.slice(0, 30).map(async (project) => {
    try {
      return normalizeHealth(await projectHealth(String(project._id)));
    } catch {
      return null;
    }
  }));
  const projectHealthList = healthResults
    .filter((item): item is ProjectHealthDto => item !== null)
    .sort((a, b) => a.score - b.score)
    .slice(0, 5);

  const workloadList = (await workload())
    .map((item) => ({
      userId: String(item?.userId ?? ''),
      name: String(item?.name ?? 'Unnamed member'),
      activeTasks: Number(item?.activeTasks ?? 0),
      estimatedHours: Number(item?.estimatedHours ?? 0),
      loggedHours: Number(item?.loggedHours ?? 0),
      capacityHours: Number(item?.capacityHours ?? 0),
      utilization: Number(item?.utilization ?? 0),
    }))
    .sort((a, b) => b.utilization - a.utilization || b.activeTasks - a.activeTasks)
    .slice(0, 6);

  const outstandingInvoices = financeInvoices.filter((invoice) => Number(invoice.totals?.balance || 0) > 0);
  const outstanding = outstandingInvoices.reduce((sum, invoice) => sum + Number(invoice.totals?.balance || 0), 0);
  const overdueAmount = outstandingInvoices
    .filter((invoice) => new Date(invoice.dueDate).getTime() < now.getTime())
    .reduce((sum, invoice) => sum + Number(invoice.totals?.balance || 0), 0);
  const collected = allPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const contractValue = allProjects.reduce((sum, project) => sum + Number(project.budget || 0), 0);
  const cost = financeExpenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const profit = collected - cost;
  const financeSnapshot = {
    contractValue: round(contractValue),
    collected: round(collected),
    outstanding: round(outstanding),
    overdue: round(overdueAmount),
    profit: round(profit),
    margin: collected ? round((profit / collected) * 100) : 0,
  };

  ok(res, {
    stats,
    charts,
    recentLeads,
    recentActivities,
    activities: recentActivities,
    upcomingFollowUps,
    overdueFollowUps,
    attentionProjects,
    projectsNeedingAttention: attentionProjects,
    overdueTasks: overdueTasksList,
    recentPayments,
    workflow: workflow.slice(0, 12),
    workflowSummary,
    projectHealth: projectHealthList,
    workload: workloadList,
    financeSnapshot,
    sections: {
      recentLeads,
      recentActivities,
      upcomingFollowUps,
      overdueFollowUps,
      attentionProjects,
      overdueTasks: overdueTasksList,
      recentPayments,
    },
  });
}));
