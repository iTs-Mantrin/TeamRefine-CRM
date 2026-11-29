import type { Request } from 'express';
import { models, type Model, type Types } from 'mongoose';
import {
  DEFAULT_SETTINGS,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseStatus,
  type InvoiceLineItemDto,
  type InvoiceStatus,
  type InvoiceTotalsDto,
} from '@teamrefine/shared';
import { Expense } from '../models/Expense';
import { Invoice } from '../models/Invoice';
import { Payment } from '../models/Payment';
import { Project } from '../models/Project';
import { Quotation } from '../models/Quotation';
import { TimeLog } from '../models/TimeLog';
import { ApiError } from '../utils/apiError';
import { nextId } from '../utils/idGenerator';
import { diffObjects, recordAudit } from './audit';
import { notifyAdmins } from './notification';
import { deferEffects, notDeleted, withFinancialTransaction } from './finance';

const round = (value: number): number => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export interface CreateInvoiceInput {
  client: string;
  project?: string;
  quotation?: string;
  issueDate?: Date;
  dueDate: Date;
  status?: InvoiceStatus;
  lineItems: InvoiceLineItemDto[];
  taxRate?: number;
  amountPaid?: number;
  notes?: string;
}

export type UpdateInvoiceInput = Partial<CreateInvoiceInput>;

export interface CreateExpenseInput {
  title: string;
  category: ExpenseCategory;
  amount: number;
  date?: Date;
  project?: string;
  vendor?: string;
  paymentMethod?: string;
  status?: ExpenseStatus;
  billable?: boolean;
  receiptPath?: string;
  notes?: string;
}

export type UpdateExpenseInput = Partial<CreateExpenseInput>;

export interface GstRateSummary {
  taxRate: number;
  count: number;
  taxableValue: number;
  taxAmount: number;
  total: number;
}

export interface GstExpenseSummary {
  category: ExpenseCategory;
  count: number;
  amount: number;
}

export interface GstSummary {
  from: string;
  to: string;
  invoices: GstRateSummary[];
  expenses: GstExpenseSummary[];
  totals: {
    taxableValue: number;
    taxAmount: number;
    invoiceTotal: number;
    expenseTotal: number;
    net: number;
  };
}

export interface ProjectProfit {
  projectId: string;
  name: string;
  budget: number;
  contractValue: number;
  invoiced: number;
  collected: number;
  revenue: number;
  expenses: number;
  timeCost: number;
  cost: number;
  profit: number;
  margin: number;
}

export interface AgingBucket {
  label: string;
  min: number;
  max: number | null;
  count: number;
  amount: number;
}

export interface AgingTotals {
  '0-30': number;
  '31-60': number;
  '61-90': number;
  '90+': number;
  total: number;
}

export interface AgingReceivables {
  buckets: AgingBucket[];
  totals: AgingTotals;
}

interface TimeLogCostRecord {
  project?: Types.ObjectId | string;
  hours?: number;
  hourlyRate?: number;
  rate?: number;
  cost?: number;
}

export function computeInvoiceTotals(
  items: InvoiceLineItemDto[],
  taxRate: number,
  amountPaid = 0,
): InvoiceTotalsDto {
  const subtotal = items.reduce(
    (sum, item) => sum + Number(item.amount ?? Number(item.quantity) * Number(item.rate)),
    0,
  );
  const rate = Number(taxRate) || 0;
  const taxAmount = (subtotal * rate) / 100;
  const total = subtotal + taxAmount;
  const paid = Number(amountPaid) || 0;
  return {
    subtotal: round(subtotal),
    taxRate: round(rate),
    taxAmount: round(taxAmount),
    total: round(total),
    amountPaid: round(paid),
    balance: round(Math.max(0, total - paid)),
  };
}

export async function createInvoice(input: CreateInvoiceInput, req?: Request) {
  const totals = computeInvoiceTotals(input.lineItems, input.taxRate ?? 0, input.amountPaid ?? 0);
  const code = await nextId(DEFAULT_SETTINGS.idPrefixes.invoice);
  const effects = deferEffects();
  const invoice = await withFinancialTransaction(async (session) => {
    const doc = new Invoice({
      code,
      client: input.client,
      project: input.project,
      quotation: input.quotation,
      issueDate: input.issueDate ?? new Date(),
      dueDate: input.dueDate,
      status: input.status ?? 'Draft',
      lineItems: input.lineItems,
      taxRate: totals.taxRate,
      totals,
      notes: input.notes,
      createdBy: req?.user?.id,
    });
    await doc.save({ session });
    await recordAudit({ entity: 'Invoice', entityId: doc.code, action: 'create', req });
    effects.add(() => notifyAdmins({
      type: 'Invoice Created',
      title: 'Invoice created',
      message: `${doc.code} was created and is awaiting follow-up.`,
      entity: 'Invoice',
      entityId: String(doc._id),
      link: '/invoices',
      settingKey: 'invoiceDue',
    }));
    return doc;
  });
  await effects.flush();

  return invoice;
}

export async function updateInvoice(id: string, input: UpdateInvoiceInput, req?: Request) {
  return withFinancialTransaction(async (session) => {
    const invoice = await Invoice.findOne({ _id: id, ...notDeleted }).session(session ?? null);
    if (!invoice) throw ApiError.notFound('Invoice not found');

    const before = invoice.toObject();
    if (input.client !== undefined) invoice.client = input.client as never;
    if (input.project !== undefined) invoice.project = input.project as never;
    if (input.quotation !== undefined) invoice.quotation = input.quotation as never;
    if (input.issueDate !== undefined) invoice.issueDate = new Date(input.issueDate);
    if (input.dueDate !== undefined) invoice.dueDate = new Date(input.dueDate);
    if (input.status !== undefined) invoice.status = input.status;
    if (input.notes !== undefined) invoice.notes = input.notes;

    const lineItems = input.lineItems ?? invoice.lineItems;
    const taxRate = input.taxRate ?? invoice.taxRate;
    const amountPaid = input.amountPaid ?? invoice.totals.amountPaid;
    invoice.lineItems = lineItems as never;
    invoice.taxRate = taxRate;
    invoice.totals = computeInvoiceTotals(lineItems, taxRate, amountPaid);
    if (invoice.status === 'Paid' && invoice.totals.balance <= 0 && !invoice.paidAt) {
      invoice.paidAt = new Date();
    }
    invoice.updatedBy = req?.user?.id as never;
    await invoice.save({ session });

    await recordAudit({
      entity: 'Invoice',
      entityId: invoice.code,
      action: 'update',
      req,
      changes: diffObjects(before, invoice.toObject()),
    });

    return invoice;
  });
}

export async function recordInvoicePayment(id: string, amount: number, req?: Request) {
  const effects = deferEffects();
  const invoice = await withFinancialTransaction(async (session) => {
    const doc = await Invoice.findOne({ _id: id, ...notDeleted }).session(session ?? null);
    if (!doc) throw ApiError.notFound('Invoice not found');

    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) throw ApiError.badRequest('Payment amount must be greater than zero');

    const before = doc.toObject();
    const amountPaid = Number(doc.totals.amountPaid || 0) + value;
    doc.totals = computeInvoiceTotals(doc.lineItems, doc.taxRate, amountPaid);
    if (doc.totals.balance <= 0) {
      doc.status = 'Paid';
      doc.paidAt = new Date();
    }
    doc.updatedBy = req?.user?.id as never;
    await doc.save({ session });

    await recordAudit({
      entity: 'Invoice',
      entityId: doc.code,
      action: 'update',
      req,
      changes: diffObjects(before, doc.toObject()),
    });
    effects.add(() => notifyAdmins({
      type: 'Invoice Payment',
      title: 'Invoice payment recorded',
      message: `${round(value)} was recorded against ${doc.code}.`,
      entity: 'Invoice',
      entityId: String(doc._id),
      link: '/invoices',
      settingKey: 'paymentDue',
    }));
    return doc;
  });
  await effects.flush();

  return invoice;
}

export async function createExpense(input: CreateExpenseInput, req?: Request) {
  const expense = await Expense.create({
    code: await nextId(DEFAULT_SETTINGS.idPrefixes.expense),
    title: input.title,
    category: input.category,
    amount: input.amount,
    date: input.date ?? new Date(),
    project: input.project,
    vendor: input.vendor,
    paymentMethod: input.paymentMethod,
    status: input.status ?? 'Pending',
    billable: input.billable ?? false,
    receiptPath: input.receiptPath,
    notes: input.notes,
    createdBy: req?.user?.id,
  });

  await recordAudit({ entity: 'Expense', entityId: expense.code, action: 'create', req });
  await notifyAdmins({
    type: 'Expense Created',
    title: 'New expense recorded',
    message: `${expense.title} (${round(expense.amount)}) was recorded.`,
    entity: 'Expense',
    entityId: String(expense._id),
    link: '/expenses',
  });

  return expense;
}

export async function updateExpense(id: string, input: UpdateExpenseInput, req?: Request) {
  const expense = await Expense.findOne({ _id: id, deletedAt: null });
  if (!expense) throw ApiError.notFound('Expense not found');

  const before = expense.toObject();
  if (input.title !== undefined) expense.title = input.title;
  if (input.category !== undefined) expense.category = input.category;
  if (input.amount !== undefined) expense.amount = input.amount;
  if (input.date !== undefined) expense.date = new Date(input.date);
  if (input.project !== undefined) expense.project = input.project as never;
  if (input.vendor !== undefined) expense.vendor = input.vendor;
  if (input.paymentMethod !== undefined) expense.paymentMethod = input.paymentMethod;
  if (input.status !== undefined) expense.status = input.status;
  if (input.billable !== undefined) expense.billable = input.billable;
  if (input.receiptPath !== undefined) expense.receiptPath = input.receiptPath;
  if (input.notes !== undefined) expense.notes = input.notes;
  expense.updatedBy = req?.user?.id as never;
  await expense.save();

  await recordAudit({
    entity: 'Expense',
    entityId: expense.code,
    action: 'update',
    req,
    changes: diffObjects(before, expense.toObject()),
  });
  await notifyAdmins({
    type: 'Expense Updated',
    title: 'Expense updated',
    message: `${expense.code} was updated.`,
    entity: 'Expense',
    entityId: String(expense._id),
    link: '/expenses',
  });

  return expense;
}

export async function approveExpense(id: string, req?: Request) {
  const expense = await Expense.findOne({ _id: id, deletedAt: null });
  if (!expense) throw ApiError.notFound('Expense not found');

  const before = expense.toObject();
  expense.status = 'Approved';
  expense.approvedAt = new Date();
  expense.approvedBy = req?.user?.id as never;
  expense.updatedBy = req?.user?.id as never;
  await expense.save();

  await recordAudit({
    entity: 'Expense',
    entityId: expense.code,
    action: 'approve',
    req,
    changes: diffObjects(before, expense.toObject()),
  });
  await notifyAdmins({
    type: 'Expense Approved',
    title: 'Expense approved',
    message: `${expense.title} (${round(expense.amount)}) was approved.`,
    entity: 'Expense',
    entityId: String(expense._id),
    link: '/expenses',
  });

  return expense;
}

export async function gstSummary(from: Date | string, to: Date | string): Promise<GstSummary> {
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    throw ApiError.badRequest('Invalid date range');
  }

  const [invoices, expenses] = await Promise.all([
    Invoice.find({
      deletedAt: null,
      status: { $ne: 'Cancelled' },
      issueDate: { $gte: start, $lte: end },
    })
      .select('taxRate totals')
      .lean(),
    Expense.find({
      deletedAt: null,
      status: { $ne: 'Rejected' },
      date: { $gte: start, $lte: end },
    })
      .select('category amount')
      .lean(),
  ]);

  const byRate = new Map<number, GstRateSummary>();
  for (const invoice of invoices) {
    const taxRate = Number(invoice.taxRate || 0);
    const entry = byRate.get(taxRate) ?? { taxRate, count: 0, taxableValue: 0, taxAmount: 0, total: 0 };
    entry.count += 1;
    entry.taxableValue += Number(invoice.totals?.subtotal || 0);
    entry.taxAmount += Number(invoice.totals?.taxAmount || 0);
    entry.total += Number(invoice.totals?.total || 0);
    byRate.set(taxRate, entry);
  }

  const invoiceGroups = [...byRate.values()]
    .sort((a, b) => a.taxRate - b.taxRate)
    .map((entry) => ({
      ...entry,
      taxableValue: round(entry.taxableValue),
      taxAmount: round(entry.taxAmount),
      total: round(entry.total),
    }));

  const expenseGroups = EXPENSE_CATEGORIES.map((category) => {
    const rows = expenses.filter((expense) => expense.category === category);
    return {
      category,
      count: rows.length,
      amount: round(rows.reduce((sum, expense) => sum + Number(expense.amount || 0), 0)),
    };
  }).filter((entry) => entry.count > 0);

  const invoiceTotal = round(invoiceGroups.reduce((sum, entry) => sum + entry.total, 0));
  const expenseTotal = round(expenseGroups.reduce((sum, entry) => sum + entry.amount, 0));

  return {
    from: start.toISOString(),
    to: end.toISOString(),
    invoices: invoiceGroups,
    expenses: expenseGroups,
    totals: {
      taxableValue: round(invoiceGroups.reduce((sum, entry) => sum + entry.taxableValue, 0)),
      taxAmount: round(invoiceGroups.reduce((sum, entry) => sum + entry.taxAmount, 0)),
      invoiceTotal,
      expenseTotal,
      net: round(invoiceTotal - expenseTotal),
    },
  };
}

async function loggedTimeCost(projectIds: string[]): Promise<Map<string, number>> {
  const costs = new Map<string, number>();
  if (!projectIds.length) return costs;

  try {
    const model = (models.TimeLog ?? TimeLog) as unknown as Model<TimeLogCostRecord> | undefined;
    if (!model || typeof model.find !== 'function') return costs;
    const logs = (await model
      .find({ project: { $in: projectIds }, deletedAt: null })
      .select('project hours hourlyRate rate cost')
      .lean()
      .exec()) as TimeLogCostRecord[];

    for (const log of logs) {
      if (!log.project) continue;
      const cost = log.cost != null
        ? Number(log.cost)
        : Number(log.hours || 0) * Number(log.hourlyRate ?? log.rate ?? 0);
      const key = String(log.project);
      costs.set(key, (costs.get(key) ?? 0) + (Number.isFinite(cost) ? cost : 0));
    }
  } catch {
    return costs;
  }

  return costs;
}

export async function projectProfit(projectId?: string): Promise<ProjectProfit[]> {
  const projects = await Project.find({
    deletedAt: null,
    ...(projectId ? { _id: projectId } : {}),
  })
    .select('name budget quotation')
    .lean();
  if (!projects.length) return [];

  const ids = projects.map((project) => String(project._id));
  const quotationIds = projects.map((project) => project.quotation).filter(Boolean);
  const [quotations, invoices, expenses, payments, timeCosts] = await Promise.all([
    Quotation.find({ deletedAt: null, status: 'Accepted', _id: { $in: quotationIds } })
      .select('_id total')
      .lean(),
    Invoice.find({ deletedAt: null, project: { $in: ids }, status: { $ne: 'Cancelled' } })
      .select('project totals')
      .lean(),
    Expense.find({ deletedAt: null, project: { $in: ids }, status: { $ne: 'Rejected' } })
      .select('project amount')
      .lean(),
    Payment.find({ deletedAt: null, confirmed: true, project: { $in: ids } })
      .select('project amount')
      .lean(),
    loggedTimeCost(ids),
  ]);

  return projects.map((project) => {
    const id = String(project._id);
    const quotation = quotations.find((item) => String(item._id) === String(project.quotation));
    const contractValue = quotation ? Number(quotation.total || 0) : Number(project.budget || 0);
    const projectInvoices = invoices.filter((invoice) => String(invoice.project) === id);
    const projectExpenses = expenses.filter((expense) => String(expense.project) === id);
    const invoiced = projectInvoices.reduce((sum, invoice) => sum + Number(invoice.totals?.total || 0), 0);
    const invoicePaid = projectInvoices.reduce(
      (sum, invoice) => sum + Number(invoice.totals?.amountPaid || 0),
      0,
    );
    const confirmedPaid = payments
      .filter((payment) => String(payment.project) === id)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const collected = Math.max(invoicePaid, confirmedPaid);
    const revenue = collected > 0 ? collected : invoiced > 0 ? invoiced : contractValue;
    const expenseTotal = projectExpenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
    const timeCost = timeCosts.get(id) ?? 0;
    const cost = expenseTotal + timeCost;
    const profit = revenue - cost;

    return {
      projectId: id,
      name: project.name,
      budget: round(Number(project.budget || 0)),
      contractValue: round(contractValue),
      invoiced: round(invoiced),
      collected: round(collected),
      revenue: round(revenue),
      expenses: round(expenseTotal),
      timeCost: round(timeCost),
      cost: round(cost),
      profit: round(profit),
      margin: revenue ? round((profit / revenue) * 100) : 0,
    };
  });
}

export async function agingReceivables(): Promise<AgingReceivables> {
  const now = Date.now();
  const invoices = await Invoice.find({
    deletedAt: null,
    status: { $nin: ['Paid', 'Cancelled'] },
  })
    .select('dueDate totals')
    .lean();

  const buckets: AgingBucket[] = [
    { label: '0-30', min: 0, max: 30, count: 0, amount: 0 },
    { label: '31-60', min: 31, max: 60, count: 0, amount: 0 },
    { label: '61-90', min: 61, max: 90, count: 0, amount: 0 },
    { label: '90+', min: 91, max: null, count: 0, amount: 0 },
  ];

  for (const invoice of invoices) {
    const balance = Number(invoice.totals?.balance || 0);
    if (balance <= 0) continue;
    const days = Math.max(0, Math.floor((now - new Date(invoice.dueDate).getTime()) / 86_400_000));
    const bucket = buckets.find((item) => item.max === null || (days >= item.min && days <= item.max)) ?? buckets[3];
    bucket.count += 1;
    bucket.amount += balance;
  }

  for (const bucket of buckets) bucket.amount = round(bucket.amount);
  const totals: AgingTotals = {
    '0-30': buckets[0].amount,
    '31-60': buckets[1].amount,
    '61-90': buckets[2].amount,
    '90+': buckets[3].amount,
    total: round(buckets.reduce((sum, bucket) => sum + bucket.amount, 0)),
  };

  return { buckets, totals };
}

export async function paymentReminders() {
  const now = new Date();
  const limit = new Date(now.getTime() + 7 * 86_400_000);
  const invoices = await Invoice.find({
    deletedAt: null,
    status: { $nin: ['Paid', 'Cancelled'] },
    dueDate: { $lte: limit },
  })
    .populate('client', 'name company email')
    .populate('project', 'name projectId')
    .lean();

  return invoices
    .map((invoice) => {
      const due = new Date(invoice.dueDate).getTime();
      return {
        ...invoice,
        balance: round(Number(invoice.totals?.balance || 0)),
        daysUntilDue: Math.ceil((due - now.getTime()) / 86_400_000),
        isOverdue: due < now.getTime(),
      };
    })
    .filter((invoice) => invoice.balance > 0)
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
}
