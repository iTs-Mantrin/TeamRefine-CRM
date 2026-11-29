import fs from 'fs';
import path from 'path';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { DEFAULT_SETTINGS, QUOTATION_STATUSES } from '@teamrefine/shared';
import { Quotation } from '../models/Quotation';
import { Project } from '../models/Project';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { dataScopeFilter } from '../services/rbac';
import { validate } from '../middleware/validate';
import { asyncHandler, ok, created } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit } from '../services/audit';
import { queueSync } from '../services/sheets';
import { generatePdf, money } from '../utils/pdf';
import { env } from '../config/env';

export const quotationsRouter = Router();
quotationsRouter.use(protect);

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

const itemSchema = z.object({
  description: z.string().min(1),
  quantity: z.coerce.number().min(1),
  unitPrice: z.coerce.number().min(0),
});

const quotationSchema = z.object({
  title: z.string().optional(),
  client: z.string().min(1),
  lead: z.string().optional(),
  project: z.string().optional(),
  date: z.coerce.date().optional(),
  expiryDate: z.coerce.date(),
  items: z.array(itemSchema).min(1),
  discount: z.coerce.number().min(0).default(0),
  tax: z.coerce.number().min(0).default(0),
  terms: z.string().optional(),
  status: z.enum(QUOTATION_STATUSES).default('Draft'),
});

const totals = (items: { quantity: number; unitPrice: number }[], discount: number, tax: number) => {
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const afterDiscount = Math.max(0, subtotal - discount);
  return { subtotal, total: afterDiscount + (afterDiscount * tax) / 100 };
};

quotationsRouter.get('/', authorize('quotations.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { deletedAt: null };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.quotationId = regex;
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.client) filter.client = toObjectId(String(req.query.client)) ?? '';
  const scopedFilter = scoped(req, filter, 'quotations');
  const [quotations, total] = await Promise.all([
    Quotation.find(scopedFilter).sort(getSort(req.query)).skip(skip).limit(limit).populate('client', 'clientId name company').populate('project', 'projectId name').lean(),
    Quotation.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(quotations, total, page, limit));
}));

quotationsRouter.get('/:id', authorize('quotations.read'), asyncHandler(async (req, res) => {
  const quotation = await Quotation.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'quotations')).populate('client').populate('project', 'projectId name');
  if (!quotation) throw ApiError.notFound('Quotation not found');
  ok(res, quotation);
}));

quotationsRouter.post('/', authorize('quotations.write'), validate(quotationSchema), asyncHandler(async (req, res) => {
  const data = req.body as z.infer<typeof quotationSchema>;
  const calc = totals(data.items, data.discount, data.tax);
  const quotation = await Quotation.create({
    ...data,
    client: data.client,
    project: toObjectId(data.project),
    items: data.items.map((item) => ({ ...item, amount: item.quantity * item.unitPrice })),
    subtotal: calc.subtotal,
    total: calc.total,
    quotationId: await nextId(DEFAULT_SETTINGS.idPrefixes.quotation),
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Quotation', entityId: quotation.quotationId, action: 'create', req });
  queueSync('Quotations', quotation.toObject());
  created(res, quotation, 'Quotation created');
}));

quotationsRouter.put('/:id', authorize('quotations.write'), validate(quotationSchema.partial()), asyncHandler(async (req, res) => {
  const quotation = await Quotation.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'quotations'));
  if (!quotation) throw ApiError.notFound('Quotation not found');
  const data = req.body as Partial<z.infer<typeof quotationSchema>>;
  Object.assign(quotation, data);
  if (data.items) {
    quotation.items = data.items.map((item) => ({ ...item, amount: item.quantity * item.unitPrice }));
  }
  const calc = totals(quotation.items, quotation.discount, quotation.tax);
  quotation.subtotal = calc.subtotal;
  quotation.total = calc.total;
  quotation.updatedBy = req.user?.id as never;
  await quotation.save();
  await recordAudit({ entity: 'Quotation', entityId: quotation.quotationId, action: 'update', req });
  queueSync('Quotations', quotation.toObject());
  ok(res, quotation, 'Quotation updated');
}));

quotationsRouter.post('/:id/status', authorize('quotations.write'), authorizeAny('quotations.approve', 'quotations.write'), asyncHandler(async (req, res) => {
  const quotation = await Quotation.findOne(scoped(req, { _id: req.params.id }, 'quotations'));
  if (!quotation) throw ApiError.notFound('Quotation not found');
  const status = String(req.body?.status ?? '');
  if (!QUOTATION_STATUSES.includes(status as never)) throw ApiError.badRequest('Invalid status');
  quotation.status = status;
  if (status === 'Accepted') quotation.acceptedAt = new Date();
  await quotation.save({ validateBeforeSave: false });
  queueSync('Quotations', quotation.toObject());
  ok(res, quotation, `Quotation marked ${status}`);
}));

for (const action of ['send', 'view', 'accept', 'reject'] as const) {
  const targetStatus: Record<string, string> = { send: 'Sent', view: 'Viewed', accept: 'Accepted', reject: 'Rejected' };
  const guards = action === 'accept' || action === 'reject'
    ? [authorize('quotations.write'), authorizeAny('quotations.approve', 'quotations.write')]
    : [authorize('quotations.write')];
  quotationsRouter.post(`/:id/${action}`, ...guards, asyncHandler(async (req, res) => {
    const quotation = await Quotation.findOne(scoped(req, { _id: req.params.id }, 'quotations'));
    if (!quotation) throw ApiError.notFound('Quotation not found');
    quotation.status = targetStatus[action];
    if (action === 'accept') quotation.acceptedAt = new Date();
    await quotation.save({ validateBeforeSave: false });
    await recordAudit({ entity: 'Quotation', entityId: quotation.quotationId, action, req });
    queueSync('Quotations', quotation.toObject());
    ok(res, quotation, `Quotation marked ${targetStatus[action]}`);
  }));
}

quotationsRouter.post('/:id/convert', authorize('quotations.write'), asyncHandler(async (req, res) => {
  const quotation = await Quotation.findOne(scoped(req, { _id: req.params.id }, 'quotations'));
  if (!quotation) throw ApiError.notFound('Quotation not found');
  if (quotation.status !== 'Accepted') throw ApiError.badRequest('Only accepted quotations can be converted');
  if (quotation.project) throw ApiError.conflict('Quotation already converted to a project');
  const project = await Project.create({
    projectId: await nextId(DEFAULT_SETTINGS.idPrefixes.project),
    name: req.body?.name ?? `Project for ${quotation.quotationId}`,
    client: quotation.client,
    type: req.body?.type ?? 'Website Development',
    budget: quotation.total,
    pendingAmount: quotation.total,
    status: 'Planning',
    quotation: quotation._id,
    description: req.body?.description,
    expectedDeadline: quotation.expiryDate,
    createdBy: req.user?.id,
  });
  quotation.project = project._id as never;
  await quotation.save({ validateBeforeSave: false });
  queueSync('Quotations', quotation.toObject());
  queueSync('Projects', project.toObject());
  created(res, project, 'Project created from quotation');
}));

quotationsRouter.get('/:id/pdf', authorize('quotations.read'), authorizeAny('quotations.download', 'quotations.export', 'quotations.read'), asyncHandler(async (req, res) => {
  const quotation = await Quotation.findOne(scoped(req, { _id: req.params.id }, 'quotations')).populate('client', 'name company email');
  if (!quotation) throw ApiError.notFound('Quotation not found');
  const filename = `quotation-${quotation.quotationId}.pdf`;
  const outputPath = await generatePdf(filename, (doc, ctx) => {
    doc.fontSize(22).fillColor('#0f172a').text(ctx.companyName);
    doc.fontSize(11).fillColor('#64748b').text('QUOTATION', { align: 'right' });
    doc.moveDown();
    doc.fontSize(16).fillColor('#0f172a').text(quotation.quotationId);
    doc.fontSize(10).fillColor('#475569');
    doc.text(`Client: ${(quotation.client as { name?: string } | null)?.name ?? ''}`);
    doc.text(`Date: ${quotation.date.toDateString()}   Expiry: ${quotation.expiryDate.toDateString()}`);
    doc.moveDown();
    const tableTop = doc.y;
    doc.fontSize(10).fillColor('#0f172a');
    doc.text('Description', 50, tableTop); doc.text('Qty', 300, tableTop); doc.text('Rate', 360, tableTop); doc.text('Amount', 450, tableTop);
    doc.moveTo(50, tableTop + 18).lineTo(550, tableTop + 18).strokeColor('#cbd5e1').stroke();
    let y = tableTop + 26;
    for (const item of quotation.items) {
      doc.fillColor('#334155').text(item.description, 50, y, { width: 240 });
      doc.text(String(item.quantity), 300, y); doc.text(money(item.unitPrice, ctx.currencySymbol), 360, y); doc.text(money(item.amount, ctx.currencySymbol), 450, y);
      y += 22;
    }
    doc.moveDown(2);
    const totalsY = Math.max(y + 12, doc.y);
    doc.text(`Subtotal: ${money(quotation.subtotal, ctx.currencySymbol)}`, 330, totalsY);
    doc.text(`Discount: ${money(quotation.discount, ctx.currencySymbol)}`, 330, totalsY + 16);
    doc.text(`Tax: ${ money(quotation.tax, ctx.currencySymbol)}`, 330, totalsY + 32);
    doc.fontSize(13).fillColor('#0f172a').text(`Total: ${money(quotation.total, ctx.currencySymbol)}`, 330, totalsY + 52);
    if (quotation.terms) {
      doc.fontSize(9).fillColor('#64748b').moveDown(3).text('Terms & Conditions', 50);
      doc.text(quotation.terms, 50, doc.y + 6, { width: 500 });
    }
  });
  quotation.pdfPath = path.relative(env.UPLOAD_DIR, outputPath);
  await quotation.save({ validateBeforeSave: false });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  fs.createReadStream(outputPath).pipe(res);
}));

quotationsRouter.delete('/:id', authorize('quotations.delete'), asyncHandler(async (req, res) => {
  const quotation = await Quotation.findOne(scoped(req, { _id: req.params.id }, 'quotations'));
  if (!quotation) throw ApiError.notFound('Quotation not found');
  quotation.deletedAt = new Date();
  await quotation.save({ validateBeforeSave: false });
  ok(res, { deleted: true }, 'Quotation deleted');
}));
