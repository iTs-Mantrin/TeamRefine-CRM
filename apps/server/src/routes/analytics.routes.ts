import { Router, type Request } from 'express';
import { Lead } from '../models/Lead';
import { Project } from '../models/Project';
import { Payment } from '../models/Payment';
import { Quotation } from '../models/Quotation';
import { Client } from '../models/Client';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { dataScopeFilter } from '../services/rbac';

export const analyticsRouter = Router();
analyticsRouter.use(protect, authorize('reports.read'), authorizeAny('reports.view', 'reports.read'));

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

function dates(req: { query: Record<string, unknown> }) {
  const now = new Date();
  const from = req.query.from ? new Date(String(req.query.from)) : new Date(now.getFullYear(), 0, 1);
  const to = req.query.to ? new Date(String(req.query.to)) : now;
  return { from, to };
}

const monthsBetween = (from: Date, to: Date) => {
  const keys: string[] = [];
  const cursor = new Date(from.getFullYear(), from.getMonth(), 1);
  while (cursor <= to && keys.length < 24) {
    keys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return keys;
};
const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

analyticsRouter.get('/leads', asyncHandler(async (req, res) => {
  const { from, to } = dates(req);
  const leads = await Lead.find(scoped(req, { deletedAt: null, createdAt: { $gte: from, $lte: to } }, 'leads')).select('status source createdAt convertedAt').lean();
  const months = monthsBetween(from, to);
  const sources = [...new Set(leads.map((l) => l.source))];
  const statuses = [...new Set(leads.map((l) => l.status))];
  ok(res, {
    total: leads.length,
    converted: leads.filter((l) => l.convertedAt).length,
    bySource: sources.map((source) => ({ name: source, value: leads.filter((l) => l.source === source).length })),
    byStatus: statuses.map((status) => ({ name: status, value: leads.filter((l) => l.status === status).length })),
    trend: months.map((month) => ({ month, leads: leads.filter((l) => keyOf(new Date(l.createdAt)) === month).length })),
  });
}));

analyticsRouter.get('/projects', asyncHandler(async (req, res) => {
  const { from, to } = dates(req);
  const projects = await Project.find(scoped(req, { deletedAt: null, createdAt: { $gte: from, $lte: to } }, 'projects')).select('status type progress budget createdAt expectedDeadline completedDate').lean();
  const types = [...new Set(projects.map((p) => p.type))];
  ok(res, {
    total: projects.length,
    completed: projects.filter((p) => p.status === 'Completed').length,
    averageProgress: projects.length ? Math.round(projects.reduce((sum, p) => sum + Number(p.progress || 0), 0) / projects.length) : 0,
    byStatus: [...new Set(projects.map((p) => p.status))].map((status) => ({ name: status, value: projects.filter((p) => p.status === status).length })),
    byType: types.map((type) => ({ name: type, value: projects.filter((p) => p.type === type).length })),
    budgetByType: types.map((type) => ({ name: type, value: projects.filter((p) => p.type === type).reduce((s, p) => s + Number(p.budget || 0), 0) })),
  });
}));

analyticsRouter.get('/financial', asyncHandler(async (req, res) => {
  const { from, to } = dates(req);
  const [payments, quotations, clients, projects] = await Promise.all([
    Payment.find(scoped(req, { deletedAt: null, date: { $gte: from, $lte: to } }, 'payments')).select('amount date status confirmed').lean(),
    Quotation.find(scoped(req, { deletedAt: null, createdAt: { $gte: from, $lte: to } }, 'quotations')).select('total status').lean(),
    Client.countDocuments(scoped(req, { deletedAt: null }, 'clients')),
    Project.find(scoped(req, { deletedAt: null }, 'projects')).select('budget amountPaid pendingAmount').lean(),
  ]);
  const confirmed = payments.filter((p) => p.confirmed);
  const months = monthsBetween(from, to);
  ok(res, {
    totals: {
      collected: confirmed.reduce((s, p) => s + Number(p.amount || 0), 0),
      pending: Number(projects.reduce((s, p) => s + Number(p.pendingAmount || 0), 0).toFixed(2)),
      contractValue: Number(projects.reduce((s, p) => s + Number(p.budget || 0), 0).toFixed(2)),
      acceptedQuotations: quotations.filter((q) => q.status === 'Accepted').reduce((s, q) => s + Number(q.total || 0), 0),
      activeClients: clients,
    },
    trend: months.map((month) => ({ month, collected: confirmed.filter((p) => keyOf(new Date(p.date)) === month).reduce((s, p) => s + Number(p.amount || 0), 0) })),
    byStatus: ['Pending', 'Partially Paid', 'Paid', 'Overdue'].map((status) => ({ name: status, value: payments.filter((p) => p.status === status).length })),
  });
}));
