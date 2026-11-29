import fs from 'fs';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { DEFAULT_SETTINGS, PAYMENT_METHODS, PAYMENT_STATUSES } from '@teamrefine/shared';
import { Payment } from '../models/Payment';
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
import { notifyAdmins, notifyClient } from '../services/notification';
import {
  deferEffects,
  notDeleted,
  paidPaymentFilter,
  recomputeClientStats,
  recomputeProjectFinancials,
  resolveProjectContractAmount,
  withFinancialTransaction,
} from '../services/finance';
import { generatePdf, money } from '../utils/pdf';

export const paymentsRouter = Router();
paymentsRouter.use(protect);

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

const paymentSchema = z.object({
  client: z.string().min(1),
  project: z.string().optional(),
  quotation: z.string().optional(),
  amount: z.coerce.number().positive(),
  date: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  method: z.enum(PAYMENT_METHODS).default('Bank Transfer'),
  transactionRef: z.string().optional(),
  notes: z.string().optional(),
  status: z.enum(PAYMENT_STATUSES).default('Pending'),
  confirmed: z.boolean().default(false),
});

paymentsRouter.get('/', authorize('payments.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { ...notDeleted };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.paymentId = regex;
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.client) filter.client = toObjectId(String(req.query.client)) ?? '';
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.confirmed === 'true') filter.confirmed = true;
  const scopedFilter = scoped(req, filter, 'payments');
  const [payments, total] = await Promise.all([
    Payment.find(scopedFilter).sort(getSort(req.query, 'date')).skip(skip).limit(limit)
      .populate('client', 'clientId name company').populate('project', 'projectId name').lean(),
    Payment.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(payments, total, page, limit));
}));

paymentsRouter.get('/:id', authorize('payments.read'), asyncHandler(async (req, res) => {
  const payment = await Payment.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'payments')).populate('client').populate('project', 'projectId name');
  if (!payment) throw ApiError.notFound('Payment not found');
  ok(res, payment);
}));

paymentsRouter.post('/', authorize('payments.write'), validate(paymentSchema), asyncHandler(async (req, res) => {
  const effects = deferEffects();
  const payment = await withFinancialTransaction(async (session) => {
    const doc = new Payment({
      ...req.body,
      client: req.body.client,
      project: toObjectId(req.body.project),
      quotation: toObjectId(req.body.quotation),
      paymentId: await nextId(DEFAULT_SETTINGS.idPrefixes.payment),
      recordedBy: req.user?.id,
      confirmed: false,
      createdBy: req.user?.id,
    });
    await doc.save({ session });
    await recordAudit({ entity: 'Payment', entityId: doc.paymentId, action: 'create', req });
    effects.add(() => queueSync('Payments', doc.toObject()));
    effects.add(() => notifyAdmins({
      type: 'Payment Due',
      title: 'Payment recorded',
      message: `${doc.paymentId}: ${doc.amount} recorded and awaiting confirmation.`,
      entity: 'Payment',
      entityId: String(doc._id),
      settingKey: 'paymentDue',
    }));
    return doc;
  });
  await effects.flush();
  created(res, payment, 'Payment recorded (not yet confirmed)');
}));

paymentsRouter.put('/:id', authorize('payments.write'), validate(paymentSchema.partial()), asyncHandler(async (req, res) => {
  const effects = deferEffects();
  const payment = await withFinancialTransaction(async (session) => {
    const doc = await Payment.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'payments')).session(session ?? null);
    if (!doc) throw ApiError.notFound('Payment not found');
    const wasConfirmed = doc.confirmed;
    const previousProjectId = doc.project ? String(doc.project) : undefined;
    const clientId = String(doc.client);

    Object.assign(doc, { ...req.body, confirmed: false });
    doc.updatedBy = req.user?.id as never;
    await doc.save({ session });

    if (wasConfirmed) {
      const currentProjectId = doc.project ? String(doc.project) : undefined;
      const projectIds = [...new Set([previousProjectId, currentProjectId].filter((id): id is string => Boolean(id)))];
      for (const projectId of projectIds) await recomputeProjectFinancials(projectId, session);
      await recomputeClientStats(clientId, session);
    }

    await recordAudit({ entity: 'Payment', entityId: doc.paymentId, action: 'update', req });
    effects.add(() => queueSync('Payments', doc.toObject()));
    return doc;
  });
  await effects.flush();
  ok(res, payment, 'Payment updated (confirmation reset)');
}));

paymentsRouter.post('/:id/confirm', authorize('payments.write'), authorizeAny('payments.approve', 'payments.write'), asyncHandler(async (req, res) => {
  const effects = deferEffects();
  const payment = await withFinancialTransaction(async (session) => {
    const doc = await Payment.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'payments')).session(session ?? null);
    if (!doc) throw ApiError.notFound('Payment not found');
    if (doc.confirmed) throw ApiError.conflict('Payment already confirmed');

    const projectForTotals = doc.project
      ? await Project.findById(doc.project).session(session ?? null)
      : null;
    const contractAmount = projectForTotals
      ? await resolveProjectContractAmount(projectForTotals, session)
      : Number(doc.amount);
    const otherPayments = doc.project
      ? await Payment.find({ project: doc.project, ...paidPaymentFilter, _id: { $ne: doc._id } })
        .select('amount')
        .lean()
        .session(session ?? null)
      : [];
    const cumulativePaid = otherPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0) + Number(doc.amount);

    doc.confirmed = true;
    doc.status = cumulativePaid >= contractAmount ? 'Paid' : 'Partially Paid';
    await doc.save({ validateBeforeSave: false, session });
    if (doc.project) await recomputeProjectFinancials(String(doc.project), session);
    await recomputeClientStats(String(doc.client), session);
    await recordAudit({
      entity: 'Payment',
      entityId: doc.paymentId,
      action: 'update',
      req,
      changes: [{ field: 'confirmed', current: true }],
    });
    effects.add(() => queueSync('Payments', doc.toObject()));
    effects.add(async () => {
      if (projectForTotals?.portalAccess) {
        await notifyClient({
          type: 'Payment Reminder',
          title: 'Payment received',
          message: `We have received your payment of ${doc.amount}. Thank you!`,
          entity: 'Payment',
          entityId: String(doc._id),
          portalAccessId: String(projectForTotals.portalAccess),
          clientId: String(doc.client),
        });
      }
    });
    return doc;
  });
  await effects.flush();
  ok(res, payment, 'Payment confirmed');
}));

paymentsRouter.get('/:id/receipt', authorize('payments.read'), authorizeAny('payments.download', 'payments.export', 'payments.read'), asyncHandler(async (req, res) => {
  const payment = await Payment.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'payments')).populate('client', 'name company').populate('project', 'name projectId');
  if (!payment) throw ApiError.notFound('Payment not found');
  const filename = `receipt-${payment.paymentId}.pdf`;
  const outputPath = await generatePdf(filename, (doc, ctx) => {
    doc.fontSize(22).fillColor('#0f172a').text(ctx.companyName);
    doc.fontSize(11).fillColor('#64748b').text('PAYMENT RECEIPT', { align: 'right' });
    doc.moveDown();
    doc.fontSize(15).fillColor('#0f172a').text(payment.paymentId);
    doc.fontSize(10).fillColor('#475569');
    doc.text(`Client: ${(payment.client as { name?: string } | null)?.name ?? ''}`);
    doc.text(`Project: ${(payment.project as { name?: string } | null)?.name ?? ''}`);
    doc.text(`Date: ${payment.date.toDateString()}`);
    doc.text(`Method: ${payment.method}`);
    if (payment.transactionRef) doc.text(`Reference: ${payment.transactionRef}`);
    doc.moveDown(2);
    doc.fontSize(18).fillColor('#2563eb').text(money(payment.amount, ctx.currencySymbol));
    doc.moveDown(2).fontSize(9).fillColor('#64748b').text(payment.confirmed ? 'Payment confirmed and received.' : 'This payment has not yet been confirmed.');
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  fs.createReadStream(outputPath).pipe(res);
}));

paymentsRouter.delete('/:id', authorize('payments.delete'), asyncHandler(async (req, res) => {
  await withFinancialTransaction(async (session) => {
    const payment = await Payment.findOne(scoped(req, { _id: req.params.id, ...notDeleted }, 'payments')).session(session ?? null);
    if (!payment) throw ApiError.notFound('Payment not found');
    const projectId = payment.project ? String(payment.project) : undefined;
    const clientId = String(payment.client);
    payment.deletedAt = new Date();
    await payment.save({ validateBeforeSave: false, session });
    if (projectId) await recomputeProjectFinancials(projectId, session);
    await recomputeClientStats(clientId, session);
  });
  ok(res, { deleted: true }, 'Payment deleted');
}));
