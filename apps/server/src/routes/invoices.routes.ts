import fs from 'fs';
import type { Request } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { INVOICE_STATUSES, type InvoiceLineItemDto } from '@teamrefine/shared';
import { Invoice } from '../models/Invoice';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { dataScopeFilter } from '../services/rbac';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { generatePdf, money } from '../utils/pdf';
import { diffObjects, recordAudit } from '../services/audit';
import { notify, notifyAdmins } from '../services/notification';
import { createInvoice, recordInvoicePayment, updateInvoice } from '../services/finance-advanced';
import { deferEffects, notDeleted, withFinancialTransaction } from '../services/finance';

export const invoicesRouter = Router();
invoicesRouter.use(protect);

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

const lineItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.coerce.number().positive(),
  rate: z.coerce.number().min(0),
});

const invoiceBaseSchema = z.object({
  client: z.string().min(1),
  project: z.string().optional(),
  quotation: z.string().optional(),
  issueDate: z.coerce.date().optional(),
  dueDate: z.coerce.date(),
  status: z.enum(INVOICE_STATUSES).default('Draft'),
  taxRate: z.coerce.number().min(0).max(100).default(0),
  amountPaid: z.coerce.number().min(0).default(0),
  lineItems: z.array(lineItemSchema).min(1),
  notes: z.string().optional(),
});

const invoiceCreateSchema = invoiceBaseSchema.refine(
  (data) => data.dueDate >= (data.issueDate ?? new Date()),
  { message: 'dueDate must be on or after issueDate', path: ['dueDate'] },
);

const invoiceUpdateSchema = invoiceBaseSchema.partial().refine(
  (data) => !data.issueDate || !data.dueDate || data.dueDate >= data.issueDate,
  { message: 'dueDate must be on or after issueDate', path: ['dueDate'] },
);

const toItems = (items: z.infer<typeof lineItemSchema>[]): InvoiceLineItemDto[] =>
  items.map((item) => ({
    description: item.description,
    quantity: item.quantity,
    rate: item.rate,
    amount: Math.round(item.quantity * item.rate * 100) / 100,
  }));

async function removeInvoice(id: string, req: Request) {
  await withFinancialTransaction(async (session) => {
    const invoice = await Invoice.findOne(scoped(req, { _id: id, ...notDeleted }, 'invoices')).session(session ?? null);
    if (!invoice) throw ApiError.notFound('Invoice not found');
    invoice.deletedAt = new Date();
    await invoice.save({ validateBeforeSave: false, session });
    await recordAudit({ entity: 'Invoice', entityId: invoice.code, action: 'delete', req });
  });
}

invoicesRouter.get('/', authorize('invoices.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { ...notDeleted };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.code = regex;
  if (req.query.client) filter.client = toObjectId(String(req.query.client)) ?? '';
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.status) filter.status = String(req.query.status);
  const { from, to } = dateRange(req.query as Record<string, unknown>);
  if (from || to) filter.issueDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  const scopedFilter = scoped(req, filter, 'invoices');

  const [invoices, total] = await Promise.all([
    Invoice.find(scopedFilter)
      .sort(getSort(req.query, 'issueDate'))
      .skip(skip)
      .limit(limit)
      .populate('client', 'clientId name company')
      .populate('project', 'projectId name')
      .lean(),
    Invoice.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(invoices, total, page, limit));
}));

invoicesRouter.get('/:id', authorize('invoices.read'), asyncHandler(async (req, res) => {
  const invoice = await Invoice.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'invoices'))
    .populate('client')
    .populate('project', 'projectId name');
  if (!invoice) throw ApiError.notFound('Invoice not found');
  ok(res, invoice);
}));

invoicesRouter.get('/:id/pdf', authorize('invoices.read'), authorizeAny('invoices.download', 'invoices.read'), asyncHandler(async (req, res) => {
  const invoice = await Invoice.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'invoices')).populate('client', 'name company email');
  if (!invoice) throw ApiError.notFound('Invoice not found');

  const filename = `invoice-${invoice.code}.pdf`;
  const outputPath = await generatePdf(filename, (doc, ctx) => {
    doc.fontSize(22).fillColor('#0f172a').text(ctx.companyName);
    doc.fontSize(11).fillColor('#64748b').text('INVOICE', { align: 'right' });
    doc.moveDown();
    doc.fontSize(16).fillColor('#0f172a').text(invoice.code);
    doc.fontSize(10).fillColor('#475569');
    doc.text(`Client: ${(invoice.client as { name?: string } | null)?.name ?? ''}`);
    doc.text(`Issued: ${invoice.issueDate.toDateString()}   Due: ${invoice.dueDate.toDateString()}`);
    doc.text(`Status: ${invoice.status}`);
    doc.moveDown();

    const tableTop = doc.y;
    doc.fontSize(10).fillColor('#0f172a');
    doc.text('Description', 50, tableTop);
    doc.text('Qty', 300, tableTop);
    doc.text('Rate', 360, tableTop);
    doc.text('Amount', 450, tableTop);
    doc.moveTo(50, tableTop + 18).lineTo(550, tableTop + 18).strokeColor('#cbd5e1').stroke();
    let y = tableTop + 26;
    for (const item of invoice.lineItems) {
      doc.fillColor('#334155').text(item.description, 50, y, { width: 240 });
      doc.text(String(item.quantity), 300, y);
      doc.text(money(item.rate, ctx.currencySymbol), 360, y);
      doc.text(money(item.amount, ctx.currencySymbol), 450, y);
      y += 22;
    }

    doc.moveDown(2);
    const totalsY = Math.max(y + 12, doc.y);
    doc.fillColor('#334155');
    doc.text(`Subtotal: ${money(invoice.totals.subtotal, ctx.currencySymbol)}`, 330, totalsY);
    doc.text(`Tax (${invoice.totals.taxRate}%): ${money(invoice.totals.taxAmount, ctx.currencySymbol)}`, 330, totalsY + 16);
    doc.fontSize(13).fillColor('#0f172a').text(`Total: ${money(invoice.totals.total, ctx.currencySymbol)}`, 330, totalsY + 36);
    doc.fontSize(10).fillColor('#475569').text(`Balance due: ${money(invoice.totals.balance, ctx.currencySymbol)}`, 330, totalsY + 58);
    if (invoice.notes) {
      doc.fontSize(9).fillColor('#64748b').moveDown(3).text('Notes', 50);
      doc.text(invoice.notes, 50, doc.y + 6, { width: 500 });
    }
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  fs.createReadStream(outputPath).pipe(res);
}));

invoicesRouter.post('/', authorize('invoices.write'), asyncHandler(async (req, res) => {
  const data = parseBody(invoiceCreateSchema, req.body);
  const invoice = await createInvoice(
    {
      client: data.client,
      project: data.project,
      quotation: data.quotation,
      issueDate: data.issueDate,
      dueDate: data.dueDate,
      status: data.status,
      lineItems: toItems(data.lineItems),
      taxRate: data.taxRate,
      amountPaid: data.amountPaid,
      notes: data.notes,
    },
    req,
  );
  created(res, invoice, 'Invoice created');
}));

invoicesRouter.put('/:id', authorize('invoices.write'), asyncHandler(async (req, res) => {
  const data = parseBody(invoiceUpdateSchema, req.body);
  if (data.issueDate || data.dueDate) {
    const existing = await Invoice.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'invoices')).lean();
    if (!existing) throw ApiError.notFound('Invoice not found');
    const issueDate = data.issueDate ?? existing.issueDate;
    const dueDate = data.dueDate ?? existing.dueDate;
    if (new Date(dueDate) < new Date(issueDate)) {
      throw ApiError.badRequest('dueDate must be on or after issueDate');
    }
  }

  const { lineItems, ...rest } = data;
  const invoice = await updateInvoice(
    req.params.id,
    {
      ...rest,
      ...(lineItems ? { lineItems: toItems(lineItems) } : {}),
    },
    req,
  );
  ok(res, invoice, 'Invoice updated');
}));

invoicesRouter.post('/:id/send', authorize('invoices.write'), asyncHandler(async (req, res) => {
  const effects = deferEffects();
  const invoice = await withFinancialTransaction(async (session) => {
    const doc = await Invoice.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'invoices')).session(session ?? null);
    if (!doc) throw ApiError.notFound('Invoice not found');

    const before = doc.toObject();
    doc.status = 'Sent';
    doc.sentAt = new Date();
    doc.updatedBy = req.user?.id as never;
    await doc.save({ validateBeforeSave: false, session });

    await recordAudit({
      entity: 'Invoice',
      entityId: doc.code,
      action: 'send',
      req,
      changes: diffObjects(before, doc.toObject()),
    });
    effects.add(() => notifyAdmins({
      type: 'Invoice Sent',
      title: 'Invoice sent',
      message: `${doc.code} was marked as sent.`,
      entity: 'Invoice',
      entityId: String(doc._id),
      link: '/invoices',
      settingKey: 'invoiceDue',
    }));
    effects.add(() => notify({
      type: 'Invoice Sent',
      title: 'Invoice sent',
      message: `Invoice ${doc.code} for ${doc.totals.total} is now available.`,
      entity: 'Invoice',
      entityId: String(doc._id),
      clientId: String(doc.client),
      link: '/portal',
    }));
    return doc;
  });
  await effects.flush();
  ok(res, invoice, 'Invoice sent');
}));

invoicesRouter.post('/:id/payment', authorize('invoices.write'), asyncHandler(async (req, res) => {
  const { amount } = parseBody(z.object({ amount: z.coerce.number().positive() }), req.body);
  const existing = await Invoice.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'invoices')).select('_id').lean();
  if (!existing) throw ApiError.notFound('Invoice not found');
  const invoice = await recordInvoicePayment(req.params.id, amount, req);
  ok(res, invoice, 'Payment recorded');
}));

invoicesRouter.delete('/', authorize('invoices.delete'), asyncHandler(async (req, res) => {
  const { id } = parseBody(z.object({ id: z.string().min(1) }), req.body);
  await removeInvoice(id, req);
  ok(res, { deleted: true }, 'Invoice deleted');
}));

invoicesRouter.delete('/:id', authorize('invoices.delete'), asyncHandler(async (req, res) => {
  await removeInvoice(req.params.id, req);
  ok(res, { deleted: true }, 'Invoice deleted');
}));
