import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { Project } from '../models/Project';
import { Client } from '../models/Client';
import { Milestone } from '../models/Milestone';
import { Task } from '../models/Task';
import { ProjectUpdate } from '../models/ProjectUpdate';
import { Document } from '../models/Document';
import { Quotation } from '../models/Quotation';
import { Payment } from '../models/Payment';
import { Notification } from '../models/Notification';
import { INTERACTION_PRIORITIES, PortalInteraction } from '../models/PortalInteraction';
import { Setting } from '../models/Setting';
import { AdminUser } from '../models/AdminUser';
import { portalAuth, requireSection } from '../middleware/auth';
import { portalLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { recordAudit } from '../services/audit';
import { notifyAdmins } from '../services/notification';

export const portalRouter = Router();
portalRouter.use(portalLimiter);
portalRouter.use(portalAuth);

const interactionSchema = z.object({
  authorName: z.string().min(1).max(120),
  authorEmail: z.string().email().optional(),
  subject: z.string().max(160).optional(),
  title: z.string().max(160).optional(),
  message: z.string().max(5000).optional(),
  description: z.string().max(5000).optional(),
  question: z.string().max(5000).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  priority: z.enum(INTERACTION_PRIORITIES).optional(),
  milestone: z.string().optional(),
})
  .transform((data) => ({
    authorName: data.authorName,
    authorEmail: data.authorEmail,
    subject: data.subject ?? data.title,
    message: data.message ?? data.description ?? data.question ?? '',
    rating: data.rating,
    priority: data.priority,
    milestone: data.milestone,
  }))
  .refine((data) => data.message.trim().length > 0, {
    path: ['message'],
    message: 'Message is required',
  });

const scopedProject = (req: import('express').Request) => req.portal!.projectId;

portalRouter.get('/', requireSection('overview'), asyncHandler(async (req, res) => {
  const projectId = scopedProject(req);
  const allowedSections = req.portal!.allowedSections;
  const allows = (section: string) => allowedSections.includes(section);
  const [project, client] = await Promise.all([
    Project.findOne({ _id: projectId, deletedAt: null, archived: false })
      .select('projectId name type description scope startDate expectedDeadline status progress priority technologies clientVisibleNotes manager createdAt budget amountPaid pendingAmount')
      .populate('manager', 'name title')
      .lean(),
    Client.findById(req.portal!.clientId).select('name company email').lean(),
  ]);
  if (!project) throw ApiError.notFound('Project not found');

  const [milestones, updates, tasks, documents, payments, quotations, unread] = await Promise.all([
    Milestone.find({ project: projectId, clientVisible: true, deletedAt: null }).sort({ order: 1 }).select('name description dueDate status progress completedDate approvedByClient order').lean(),
    ProjectUpdate.find({ project: projectId, visibility: 'Client Visible', deletedAt: null }).sort({ date: -1 }).limit(20).select('title description date').lean(),
    Task.countDocuments({ project: projectId, clientVisible: true, deletedAt: null, status: { $ne: 'Completed' } }),
    Document.countDocuments({ project: projectId, visibility: 'Client Visible', deletedAt: null }),
    Payment.find({ project: projectId, deletedAt: null, confirmed: true }).sort({ date: -1 }).select('amount date status dueDate confirmed').lean(),
    Quotation.find({ project: projectId, client: req.portal!.clientId, deletedAt: null }).sort({ createdAt: -1 }).select('quotationId date expiryDate total status').lean(),
    Notification.countDocuments({ audience: 'client', portalAccess: req.portal!.accessId, read: false }),
  ]);

  const projectResponse = { ...project } as Record<string, unknown>;
  if (!allows('payments') && !allows('quotations')) {
    delete projectResponse.budget;
    delete projectResponse.amountPaid;
    delete projectResponse.pendingAmount;
  }

  const response: Record<string, unknown> = {
    project: projectResponse,
    client,
    sections: allowedSections,
  };
  if (allows('milestones')) response.milestones = milestones;
  if (allows('updates')) response.updates = updates;
  if (allows('payments')) response.payments = payments;
  if (allows('quotations')) response.quotations = quotations;
  if (allows('notifications')) response.unreadNotifications = unread;

  const stats: Record<string, number> = {};
  if (allows('tasks')) stats.openTasks = tasks;
  if (allows('documents')) stats.documents = documents;
  if (allows('milestones')) {
    stats.completedMilestones = milestones.filter((m) => m.status === 'Completed' || m.status === 'Approved').length;
    stats.totalMilestones = milestones.length;
  }
  if (allows('payments')) {
    stats.paid = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    stats.outstanding = Number(project.pendingAmount || 0);
  }
  if (Object.keys(stats).length) response.stats = stats;

  ok(res, response);
}));

portalRouter.get('/projects', requireSection('projects'), asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: scopedProject(req), deletedAt: null, archived: false })
    .select('projectId name type description requirements scope startDate expectedDeadline status progress priority technologies clientVisibleNotes manager')
    .populate('manager', 'name title')
    .lean();
  if (!project) throw ApiError.notFound('Project not found');
  ok(res, project);
}));

portalRouter.get('/milestones', requireSection('milestones'), asyncHandler(async (req, res) => {
  const milestones = await Milestone.find({ project: scopedProject(req), clientVisible: true, deletedAt: null })
    .sort({ order: 1 })
    .select('name description dueDate status progress completedDate approvedByClient order notes')
    .lean();
  ok(res, milestones);
}));

portalRouter.get('/tasks', requireSection('tasks'), asyncHandler(async (req, res) => {
  const tasks = await Task.find({ project: scopedProject(req), clientVisible: true, deletedAt: null })
    .sort({ dueDate: 1 })
    .select('taskId title description status priority dueDate completion clientVisible')
    .lean();
  ok(res, tasks);
}));

portalRouter.get('/updates', requireSection('updates'), asyncHandler(async (req, res) => {
  const updates = await ProjectUpdate.find({ project: scopedProject(req), visibility: 'Client Visible', deletedAt: null })
    .sort({ date: -1 })
    .select('title description date attachments')
    .populate('attachments', 'name mimeType size documentId')
    .lean();
  ok(res, updates);
}));

portalRouter.get('/documents', requireSection('documents'), asyncHandler(async (req, res) => {
  const documents = await Document.find({ project: scopedProject(req), visibility: 'Client Visible', deletedAt: null })
    .sort({ createdAt: -1 })
    .select('documentId name originalName mimeType size category createdAt')
    .lean();
  ok(res, documents);
}));

portalRouter.get('/documents/:id/download', requireSection('documents'), asyncHandler(async (req, res) => {
  const document = await Document.findOne({
    _id: req.params.id,
    project: scopedProject(req),
    client: req.portal!.clientId,
    visibility: 'Client Visible',
    deletedAt: null,
  });
  if (!document) throw ApiError.notFound('Document not found');
  const setting = await Setting.findOne({ key: 'main' }).lean();
  if (setting?.portalSettings?.allowDocumentDownload === false) throw ApiError.forbidden('Document downloads are disabled');
  if (document.externalUrl) return res.redirect(document.externalUrl);
  if (!document.path) throw ApiError.notFound('File not found');
  const fullPath = path.join(env.UPLOAD_DIR, document.path);
  if (!fs.existsSync(fullPath)) throw ApiError.notFound('File not found on disk');
  document.downloads += 1;
  await document.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'Document', entityId: document.documentId, action: 'portal', actorName: 'Client Portal', changes: [{ field: 'download', current: true }] });
  res.setHeader('Content-Type', document.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${document.originalName.replace(/["\r\n]/g, '')}"`);
  fs.createReadStream(fullPath).pipe(res);
}));

portalRouter.get('/quotations', requireSection('quotations'), asyncHandler(async (req, res) => {
  const quotations = await Quotation.find({ client: req.portal!.clientId, project: scopedProject(req), deletedAt: null })
    .sort({ createdAt: -1 })
    .select('quotationId date expiryDate items subtotal discount tax total terms status acceptedAt')
    .lean();
  ok(res, quotations);
}));

portalRouter.get('/payments', requireSection('payments'), asyncHandler(async (req, res) => {
  const payments = await Payment.find({ project: scopedProject(req), client: req.portal!.clientId, deletedAt: null })
    .sort({ date: -1 })
    .select('paymentId amount date dueDate status method confirmed')
    .lean();
  const project = await Project.findById(scopedProject(req)).select('budget amountPaid pendingAmount').lean();
  ok(res, { payments, summary: { contractAmount: project?.budget ?? 0, paid: project?.amountPaid ?? 0, outstanding: project?.pendingAmount ?? 0 } });
}));

portalRouter.get('/notifications', requireSection('notifications'), asyncHandler(async (req, res) => {
  const notifications = await Notification.find({ audience: 'client', portalAccess: req.portal!.accessId, deletedAt: null })
    .sort({ createdAt: -1 }).limit(50).select('type title message read createdAt').lean();
  ok(res, notifications);
}));

portalRouter.post('/notifications/read-all', requireSection('notifications'), asyncHandler(async (req, res) => {
  await Notification.updateMany({ audience: 'client', portalAccess: req.portal!.accessId, read: false }, { $set: { read: true, readAt: new Date() } });
  ok(res, { updated: true }, 'Notifications marked as read');
}));

const submit = (kind: string, settingKey: string) =>
  asyncHandler(async (req: import('express').Request, res: import('express').Response) => {
    const setting = await Setting.findOne({ key: 'main' }).lean();
    if (setting?.portalSettings?.[settingKey] === false) throw ApiError.forbidden('This feature is disabled for your portal');
    const data = req.body as z.infer<typeof interactionSchema>;
    if (data.milestone) {
      const milestone = await Milestone.findOne({ _id: data.milestone, project: scopedProject(req), clientVisible: true });
      if (!milestone) throw ApiError.badRequest('Invalid milestone');
    }
    const interaction = await PortalInteraction.create({
      kind,
      portalAccess: req.portal!.accessId,
      project: scopedProject(req),
      client: req.portal!.clientId,
      milestone: data.milestone,
      authorName: data.authorName,
      authorEmail: data.authorEmail,
      subject: data.subject,
      message: data.message,
      rating: data.rating,
      priority: data.priority,
    });
    const project = await Project.findById(scopedProject(req)).select('name').lean();
    const labels: Record<string, string> = {
      feedback: 'Client feedback', message: 'Client message', question: 'Client question', revision_request: 'Revision request',
    };
    await notifyAdmins({
      type: kind === 'revision_request' ? 'Revision Request' : kind === 'message' ? 'Client Message' : 'Client Feedback',
      title: `${labels[kind]}: ${project?.name ?? 'Project'}`,
      message: `${data.authorName}: ${data.message.slice(0, 400)}`,
      entity: 'PortalInteraction', entityId: String(interaction._id), link: `/app/projects/${scopedProject(req)}`,
      settingKey: kind === 'revision_request' ? 'clientFeedback' : kind === 'message' ? 'clientMessage' : 'clientFeedback',
    });
    await recordAudit({ entity: 'PortalInteraction', entityId: String(interaction._id), action: 'portal', actorName: data.authorName, changes: [{ field: 'kind', current: kind }] });
    created(res, { id: String(interaction._id) }, 'Submitted successfully. Our team has been notified.');
  });

portalRouter.post('/feedback', requireSection('feedback'), validate(interactionSchema), submit('feedback', 'allowFeedback'));
portalRouter.post('/messages', requireSection('messages'), validate(interactionSchema), submit('message', 'allowMessages'));
portalRouter.post('/questions', requireSection('messages'), validate(interactionSchema), submit('question', 'allowMessages'));
portalRouter.post('/revision-requests', requireSection('feedback'), validate(interactionSchema), submit('revision_request', 'allowFeedback'));

portalRouter.get('/interactions', requireSection('interactions'), asyncHandler(async (req, res) => {
  const interactions = await PortalInteraction.find({ portalAccess: req.portal!.accessId })
    .sort({ createdAt: -1 }).select('kind subject message rating priority status response createdAt respondedAt').lean();
  ok(res, interactions);
}));

portalRouter.post('/milestones/:id/approve', requireSection('milestones'), asyncHandler(async (req, res) => {
  const setting = await Setting.findOne({ key: 'main' }).lean();
  if (setting?.portalSettings?.allowMilestoneApproval === false) throw ApiError.forbidden('Milestone approval is disabled');
  const milestone = await Milestone.findOne({ _id: req.params.id, project: scopedProject(req), clientVisible: true, deletedAt: null });
  if (!milestone) throw ApiError.notFound('Milestone not found');
  milestone.approvedByClient = true;
  milestone.approvedAt = new Date();
  if (milestone.status !== 'Completed') milestone.status = 'Approved';
  await milestone.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'Milestone', entityId: milestone.milestoneId, action: 'portal', actorName: 'Client Portal', changes: [{ field: 'approvedByClient', current: true }] });
  await notifyAdmins({ type: 'Client Feedback', title: 'Milestone approved by client', message: `${milestone.name} was approved from the client portal.`, entity: 'Milestone', entityId: String(milestone._id), link: `/app/projects/${scopedProject(req)}` });
  ok(res, milestone, 'Milestone approved');
}));

portalRouter.get('/team', requireSection('team'), asyncHandler(async (req, res) => {
  const project = await Project.findById(scopedProject(req)).select('manager assignedTeam').lean();
  if (!project) throw ApiError.notFound('Project not found');
  const ids = [project.manager, ...(project.assignedTeam ?? [])].filter(Boolean);
  const team = await AdminUser.find({ _id: { $in: ids }, isActive: true }).select('name title email').lean();
  ok(res, team);
}));
