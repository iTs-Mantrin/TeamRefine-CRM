import type { Request } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES } from '@teamrefine/shared';
import { Expense } from '../models/Expense';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { dataScopeFilter } from '../services/rbac';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { recordAudit } from '../services/audit';
import {
  approveExpense,
  createExpense,
  updateExpense,
} from '../services/finance-advanced';

export const expensesRouter = Router();
expensesRouter.use(protect);

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  try {
    return schema.parse(body) as z.infer<T>;
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw ApiError.badRequest(
        'Validation failed',
        error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      );
    }
    throw error;
  }
}

function dateRange(query: Record<string, unknown>) {
  const from = query.from ? new Date(String(query.from)) : undefined;
  const to = query.to ? new Date(String(query.to)) : undefined;
  if (from && Number.isNaN(from.getTime())) throw ApiError.badRequest('Invalid from date');
  if (to && Number.isNaN(to.getTime())) throw ApiError.badRequest('Invalid to date');
  if (from && to && to < from) throw ApiError.badRequest('Invalid date range');
  return { from, to };
}

const expenseSchema = z.object({
  title: z.string().min(1),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.coerce.number().positive(),
  date: z.coerce.date().optional(),
  project: z.string().optional(),
  vendor: z.string().optional(),
  paymentMethod: z.string().optional(),
  status: z.enum(EXPENSE_STATUSES).default('Pending'),
  billable: z.boolean().default(false),
  receiptPath: z.string().optional(),
  notes: z.string().optional(),
});

async function removeExpense(id: string, req: Request) {
  const expense = await Expense.findOne(scoped(req, { _id: id, deletedAt: null }, 'expenses'));
  if (!expense) throw ApiError.notFound('Expense not found');
  expense.deletedAt = new Date();
  await expense.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'Expense', entityId: expense.code, action: 'delete', req });
}

expensesRouter.get('/', authorize('expenses.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { deletedAt: null };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.title = regex;
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.category) filter.category = String(req.query.category);
  if (req.query.status) filter.status = String(req.query.status);
  const { from, to } = dateRange(req.query as Record<string, unknown>);
  if (from || to) filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  const scopedFilter = scoped(req, filter, 'expenses');

  const [expenses, total] = await Promise.all([
    Expense.find(scopedFilter)
      .sort(getSort(req.query, 'date'))
      .skip(skip)
      .limit(limit)
      .populate('project', 'projectId name')
      .lean(),
    Expense.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(expenses, total, page, limit));
}));

expensesRouter.get('/:id', authorize('expenses.read'), asyncHandler(async (req, res) => {
  const expense = await Expense.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'expenses'))
    .populate('project', 'projectId name')
    .populate('approvedBy', 'name email');
  if (!expense) throw ApiError.notFound('Expense not found');
  ok(res, expense);
}));

expensesRouter.post('/', authorize('expenses.write'), asyncHandler(async (req, res) => {
  const data = parseBody(expenseSchema, req.body);
  const expense = await createExpense(
    {
      title: data.title,
      category: data.category,
      amount: data.amount,
      date: data.date,
      project: data.project,
      vendor: data.vendor,
      paymentMethod: data.paymentMethod,
      status: data.status,
      billable: data.billable,
      receiptPath: data.receiptPath,
      notes: data.notes,
    },
    req,
  );
  created(res, expense, 'Expense recorded');
}));

expensesRouter.put('/:id', authorize('expenses.write'), asyncHandler(async (req, res) => {
  const data = parseBody(expenseSchema.partial(), req.body);
  const existing = await Expense.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'expenses')).select('_id').lean();
  if (!existing) throw ApiError.notFound('Expense not found');
  const expense = await updateExpense(req.params.id, data, req);
  ok(res, expense, 'Expense updated');
}));

expensesRouter.post('/:id/approve', authorize('expenses.write'), authorizeAny('expenses.approve', 'expenses.write'), asyncHandler(async (req, res) => {
  const existing = await Expense.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'expenses')).select('_id').lean();
  if (!existing) throw ApiError.notFound('Expense not found');
  const expense = await approveExpense(req.params.id, req);
  ok(res, expense, 'Expense approved');
}));

expensesRouter.delete('/', authorize('expenses.delete'), asyncHandler(async (req, res) => {
  const { id } = parseBody(z.object({ id: z.string().min(1) }), req.body);
  await removeExpense(id, req);
  ok(res, { deleted: true }, 'Expense deleted');
}));

expensesRouter.delete('/:id', authorize('expenses.delete'), asyncHandler(async (req, res) => {
  await removeExpense(req.params.id, req);
  ok(res, { deleted: true }, 'Expense deleted');
}));
