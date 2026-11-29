import { Router, type Request } from 'express';
import { Lead } from '../models/Lead';
import { Client } from '../models/Client';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { Milestone } from '../models/Milestone';
import { Quotation } from '../models/Quotation';
import { Payment } from '../models/Payment';
import { Document } from '../models/Document';
import { searchRegex } from '../utils/query';
import { protect, authorizeAny } from '../middleware/auth';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { dataScopeFilter } from '../services/rbac';

export const searchRouter = Router();
searchRouter.use(protect, authorizeAny('reports.view', 'reports.read', 'leads.read'));

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

searchRouter.get('/', asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) throw ApiError.badRequest('Search query must be at least 2 characters');
  const regex = searchRegex(q)!;
  const [leads, clients, projects, tasks, milestones, quotations, payments, documents] = await Promise.all([
    Lead.find(scoped(req, { deletedAt: null, $or: [{ fullName: regex }, { company: regex }, { email: regex }, { leadId: regex }] }, 'leads')).select('leadId fullName company email status').limit(8).lean(),
    Client.find(scoped(req, { deletedAt: null, $or: [{ name: regex }, { company: regex }, { email: regex }, { clientId: regex }] }, 'clients')).select('clientId name company email status').limit(8).lean(),
    Project.find(scoped(req, { deletedAt: null, $or: [{ name: regex }, { projectId: regex }] }, 'projects')).select('projectId name status progress').limit(8).lean(),
    Task.find(scoped(req, { deletedAt: null, $or: [{ title: regex }, { taskId: regex }] }, 'tasks')).select('taskId title status project').limit(8).lean(),
    Milestone.find(scoped(req, { deletedAt: null, name: regex }, 'milestones')).select('milestoneId name status project').limit(8).lean(),
    Quotation.find(scoped(req, { deletedAt: null, quotationId: regex }, 'quotations')).select('quotationId status total').limit(8).lean(),
    Payment.find(scoped(req, { deletedAt: null, paymentId: regex }, 'payments')).select('paymentId amount status').limit(8).lean(),
    Document.find(scoped(req, { deletedAt: null, $or: [{ name: regex }, { originalName: regex }] }, 'documents')).select('documentId name category').limit(8).lean(),
  ]);
  const tagged = <T extends Record<string, unknown>>(type: string, rows: T[]) => rows.map(row => ({ ...row, type }));
  const results = {
    leads: tagged('lead', leads),
    clients: tagged('client', clients),
    projects: tagged('project', projects),
    tasks: tagged('task', tasks),
    milestones: tagged('milestone', milestones),
    quotations: tagged('quotation', quotations),
    payments: tagged('payment', payments),
    documents: tagged('document', documents),
  };
  ok(res, {
    query: q,
    results,
    total: Object.values(results).reduce((sum, rows) => sum + rows.length, 0),
  });
}));
