import { Router, type Request } from 'express';
import { LEAD_STATUSES, type ProjectHealthDto } from '@teamrefine/shared';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { dataScopeFilter } from '../services/rbac';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { AdminUser } from '../models/AdminUser';
import { Client } from '../models/Client';
import { FollowUp } from '../models/FollowUp';
import { Invoice } from '../models/Invoice';
import { Lead } from '../models/Lead';
import { Payment } from '../models/Payment';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { TimeLog } from '../models/TimeLog';
import { slaAlerts } from '../services/automation';
import { projectHealth } from '../services/project-tracking';

export const analyticsAdvancedRouter = Router();
analyticsAdvancedRouter.use(protect, authorize('reports.read'), authorizeAny('reports.view', 'reports.read'));

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

const FUNNEL_STAGES = [
  'New', 'Contacted', 'Responded', 'Meeting Scheduled',
  'Requirement Received', 'Proposal Sent', 'Negotiation', 'Won',
] as const;

const round = (value: number): number => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const keyOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
const refId = (value: unknown): string | undefined => {
  if (value == null) return undefined;
  if (typeof value === 'object' && value !== null && '_id' in value) {
    return String((value as { _id: unknown })._id);
  }
  return String(value);
};
const sumBy = <T>(
  records: T[],
  idOf: (record: T) => unknown,
  valueOf: (record: T) => unknown,
  id: string,
): number => records
  .filter((record) => refId(idOf(record)) === id)
  .reduce((sum, record) => sum + Number(valueOf(record) || 0), 0);

const normalizeHealth = (health: ProjectHealthDto): ProjectHealthDto => ({
  projectId: String(health?.projectId ?? ''),
  name: String(health?.name ?? 'Unnamed project'),
  score: Number.isFinite(Number(health?.score)) ? Number(health.score) : 0,
  level: (['healthy', 'warning', 'critical'].includes(String(health?.level)) ? health.level : 'warning') as ProjectHealthDto['level'],
  reasons: Array.isArray(health?.reasons) ? health.reasons.map((reason) => String(reason)) : [],
});

analyticsAdvancedRouter.get('/conversion-funnel', asyncHandler(async (req, res) => {
  const leads = await Lead.find(scoped(req, { deletedAt: null }, 'leads')).select('status convertedAt').lean();
  const total = leads.length;
  const counts: Record<string, number> = {};
  for (const status of LEAD_STATUSES) {
    counts[status] = leads.filter((lead) => lead.status === status).length;
  }

  const stageIndex = (status: unknown) =>
    FUNNEL_STAGES.indexOf(String(status) as (typeof FUNNEL_STAGES)[number]);

  const reached = FUNNEL_STAGES.map((stage) => {
    const index = stageIndex(stage);
    return leads.filter((lead) => stageIndex(lead.status) >= index).length;
  });

  const stages = FUNNEL_STAGES.map((stage, index) => ({
    status: stage,
    count: counts[stage] ?? 0,
    reached: reached[index],
    conversionRate: total ? round((reached[index] / total) * 100) : 0,
    stepConversionRate: index === 0
      ? 100
      : reached[index - 1] ? round((reached[index] / reached[index - 1]) * 100) : 0,
  }));

  const won = counts.Won ?? 0;
  ok(res, {
    total,
    stages,
    counts,
    won,
    lost: counts.Lost ?? 0,
    converted: leads.filter((lead) => lead.convertedAt).length,
    overallConversionRate: total ? round((won / total) * 100) : 0,
  });
}));

analyticsAdvancedRouter.get('/revenue-forecast', asyncHandler(async (req, res) => {
  const now = new Date();
  const historyMonths = 6;
  const from = new Date(now.getFullYear(), now.getMonth() - historyMonths + 1, 1);
  const [payments, invoices] = await Promise.all([
    Payment.find(scoped(req, { deletedAt: null, confirmed: true, date: { $gte: from, $lte: now } }, 'payments'))
      .select('amount date').lean(),
    Invoice.find(scoped(req, { deletedAt: null, status: { $nin: ['Paid', 'Cancelled'] } }, 'invoices'))
      .select('dueDate totals').lean(),
  ]);

  const collected = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const monthlyAverage = round(collected / historyMonths);
  const outstanding = invoices
    .filter((invoice) => Number(invoice.totals?.balance || 0) > 0)
    .reduce((sum, invoice) => sum + Number(invoice.totals?.balance || 0), 0);
  const outstandingShare = round(outstanding / 3);

  const actualMonthly = Array.from({ length: historyMonths }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (historyMonths - 1 - index), 1);
    const month = keyOf(date);
    return {
      month,
      collected: round(payments
        .filter((payment) => keyOf(new Date(payment.date)) === month)
        .reduce((sum, payment) => sum + Number(payment.amount || 0), 0)),
    };
  });

  const months = [1, 2, 3].map((offset) => {
    const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    return {
      month: keyOf(date),
      baseline: monthlyAverage,
      outstandingShare,
      projected: round(monthlyAverage + outstandingShare),
    };
  });

  ok(res, {
    months,
    monthlyAverage,
    outstanding: round(outstanding),
    projectedTotal: round(months.reduce((sum, month) => sum + month.projected, 0)),
    actualMonthly,
    basis: { from: from.toISOString(), to: now.toISOString(), months: historyMonths },
  });
}));

analyticsAdvancedRouter.get('/project-health', asyncHandler(async (req, res) => {
  const projects = await Project.find(scoped(req, { deletedAt: null, archived: false }, 'projects'))
    .select('_id').limit(100).lean();
  const results = await Promise.all(projects.map(async (project) => {
    try {
      return normalizeHealth(await projectHealth(String(project._id)));
    } catch {
      return null;
    }
  }));
  ok(res, results
    .filter((health): health is ProjectHealthDto => health !== null)
    .sort((a, b) => a.score - b.score));
}));

analyticsAdvancedRouter.get('/client-lifetime-value', asyncHandler(async (req, res) => {
  const [clients, payments, invoices, projects] = await Promise.all([
    Client.find(scoped(req, { deletedAt: null }, 'clients')).select('clientId name').lean(),
    Payment.find(scoped(req, { deletedAt: null, confirmed: true }, 'payments')).select('client amount').lean(),
    Invoice.find(scoped(req, { deletedAt: null, status: { $nin: ['Paid', 'Cancelled'] } }, 'invoices'))
      .select('client totals').lean(),
    Project.find(scoped(req, { deletedAt: null }, 'projects')).select('client budget').lean(),
  ]);

  const rows = clients.map((client) => {
    const id = String(client._id);
    const confirmedPayments = sumBy(payments, (payment) => payment.client, (payment) => payment.amount, id);
    const invoiceBalance = sumBy(
      invoices,
      (invoice) => invoice.client,
      (invoice) => invoice.totals?.balance,
      id,
    );
    const projectBudget = sumBy(projects, (project) => project.client, (project) => project.budget, id);
    return {
      clientId: client.clientId,
      id,
      name: client.name,
      confirmedPayments: round(confirmedPayments),
      invoiceBalance: round(invoiceBalance),
      projectBudget: round(projectBudget),
      lifetimeValue: round(confirmedPayments + invoiceBalance + projectBudget),
    };
  }).sort((a, b) => b.lifetimeValue - a.lifetimeValue);

  ok(res, rows);
}));

analyticsAdvancedRouter.get('/team-performance', asyncHandler(async (req, res) => {
  const [members, tasks, followUps, timeLogs, invoices] = await Promise.all([
    AdminUser.find(scoped(req, { deletedAt: null, isActive: true }, 'team')).select('name email role').lean(),
    Task.find(scoped(req, { deletedAt: null, status: 'Completed' }, 'tasks')).select('assignedTo').lean(),
    FollowUp.find(scoped(req, { deletedAt: null, status: 'Completed' }, 'followups')).select('assignedTo').lean(),
    TimeLog.find(scoped(req, { deletedAt: null }, 'timeLogs')).select('user hours').lean(),
    Invoice.find(scoped(req, { deletedAt: null, status: { $nin: ['Draft', 'Cancelled'] } }, 'invoices')).select('createdBy').lean(),
  ]);

  const rows = members.map((member) => {
    const id = String(member._id);
    const createdBy = (invoice: (typeof invoices)[number]) =>
      (invoice as unknown as Record<string, unknown>).createdBy;
    return {
      userId: id,
      name: member.name,
      email: member.email,
      role: member.role,
      tasksCompleted: tasks.filter((task) => refId(task.assignedTo) === id).length,
      followUpsCompleted: followUps.filter((followUp) => refId(followUp.assignedTo) === id).length,
      timeLoggedHours: round(sumBy(timeLogs, (log) => log.user, (log) => log.hours, id)),
      invoicesIssued: invoices.filter((invoice) => refId(createdBy(invoice)) === id).length,
    };
  }).sort((a, b) => b.tasksCompleted - a.tasksCompleted || b.timeLoggedHours - a.timeLoggedHours);

  ok(res, rows);
}));

analyticsAdvancedRouter.get('/sla', asyncHandler(async (_req, res) => {
  ok(res, await slaAlerts());
}));
