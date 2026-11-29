import fs from 'fs';
import path from 'path';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { VISIBILITY } from '@teamrefine/shared';
import { env } from '../config/env';
import { Document } from '../models/Document';
import { AdminUser } from '../models/AdminUser';
import { safeContentType, setSafeDownloadHeaders, upload } from '../middleware/upload';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit } from '../services/audit';
import { queueSync } from '../services/sheets';
import { notifyClient } from '../services/notification';
import { Project } from '../models/Project';
import { Client } from '../models/Client';
import { dataScopeFilter, isFullAccessUser, userHasAllPermissions } from '../services/rbac';

export const documentsRouter = Router();
documentsRouter.use(protect);

const documentSchema = z.object({
  name: z.string().min(1).optional(),
  category: z.string().default('Other'),
  client: z.string().optional(),
  project: z.string().optional(),
  visibility: z.enum(VISIBILITY).default('Internal'),
  externalUrl: z.string().url().optional(),
});

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

function query(req: Request) {
  const filter: Record<string, unknown> = { deletedAt: null };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.$or = [{ name: regex }, { originalName: regex }, { category: regex }];
  if (req.query.visibility) filter.visibility = String(req.query.visibility);
  if (req.query.client) filter.client = toObjectId(String(req.query.client)) ?? '';
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.category) filter.category = String(req.query.category);
  return scoped(req, filter, 'documents');
}

function resolveUploadPath(relativePath: string | undefined): string | null {
  if (!relativePath || path.isAbsolute(relativePath) || relativePath.includes('\0')) return null;
  const segments = relativePath.split(/[\\/]/);
  if (segments.includes('..') || segments.includes('.')) return null;
  const uploadRoot = path.resolve(env.UPLOAD_DIR);
  const fullPath = path.resolve(uploadRoot, relativePath);
  return fullPath.startsWith(`${uploadRoot}${path.sep}`) ? fullPath : null;
}

function canDownloadDocument(req: Request, document: InstanceType<typeof Document>): boolean {
  const actor = req.user;
  if (!actor) return false;
  if (isFullAccessUser(actor)) return true;
  const ownerIds = [document.uploadedBy, (document as unknown as { createdBy?: unknown }).createdBy]
    .map((value) => (value ? String(value) : ''))
    .filter(Boolean);
  return ownerIds.includes(actor.id) || document.visibility === 'Client Visible';
}

documentsRouter.get('/', authorize('documents.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = query(req);
  const [documents, total] = await Promise.all([
    Document.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate('client', 'clientId name').populate('project', 'projectId name').populate('uploadedBy', 'name').lean(),
    Document.countDocuments(filter),
  ]);
  ok(res, paginate(documents, total, page, limit));
}));

documentsRouter.get('/file', asyncHandler(async (req, res) => {
  const relativePath = String(req.query.path ?? '');
  const fullPath = resolveUploadPath(relativePath);
  if (!fullPath || !fs.existsSync(fullPath)) throw ApiError.notFound('File not found');

  const isOwnAvatar = await AdminUser.exists({ _id: req.user!.id, avatar: relativePath });
  if (!isOwnAvatar) {
    if (!userHasAllPermissions(req.user, 'documents.read')) throw ApiError.forbidden('Missing permission: documents.read');
    const document = await Document.findOne(scoped(req, { path: relativePath, deletedAt: null }, 'documents'));
    if (!document || !canDownloadDocument(req, document)) throw ApiError.notFound('File not found');
  }

  const contentType = safeContentType(undefined, relativePath);
  if (!contentType.startsWith('image/')) throw ApiError.notFound('File not found');
  setSafeDownloadHeaders(res, contentType, path.basename(relativePath), 'inline');
  fs.createReadStream(fullPath).pipe(res);
}));

documentsRouter.post('/', authorize('documents.write'), authorizeAny('documents.upload', 'documents.write'), upload.single('file'), asyncHandler(async (req, res) => {
  const parsed = documentSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Validation failed', parsed.error.flatten().fieldErrors);
  const data = parsed.data;
  if (!req.file && !data.externalUrl) throw ApiError.badRequest('A file or external URL is required');
  if (data.client && !await Client.exists(scoped(req, { _id: data.client, deletedAt: null }, 'clients'))) throw ApiError.badRequest('Client not found');
  if (data.project && !await Project.exists(scoped(req, { _id: data.project, deletedAt: null }, 'projects'))) throw ApiError.badRequest('Project not found');
  const document = await Document.create({
    name: data.name || req.file?.originalname || 'External link',
    originalName: req.file?.originalname || data.externalUrl || 'External link',
    mimeType: req.file?.mimetype || 'text/uri-list',
    size: req.file?.size || 0,
    path: req.file ? path.relative(env.UPLOAD_DIR, req.file.path) : undefined,
    externalUrl: data.externalUrl,
    category: data.category,
    client: toObjectId(data.client),
    project: toObjectId(data.project),
    visibility: data.visibility,
    uploadedBy: req.user?.id,
    documentId: await nextId('DOC'),
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Document', entityId: document.documentId, action: 'create', req });
  queueSync('Documents', document.toObject());
  if (document.visibility === 'Client Visible' && document.project) {
    const project = await Project.findOne(scoped(req, { _id: document.project }, 'projects'));
    if (project?.portalAccess) {
      await notifyClient({ type: 'Document Uploaded', title: 'New document shared', message: `${document.name} has been shared on your portal.`, entity: 'Document', entityId: String(document._id), portalAccessId: String(project.portalAccess), clientId: String(project.client) });
    }
  }
  created(res, document, 'Document uploaded');
}));

documentsRouter.put('/:id', authorize('documents.write'), validate(documentSchema.partial()), asyncHandler(async (req, res) => {
  const document = await Document.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'documents'));
  if (!document) throw ApiError.notFound('Document not found');
  const updates = { ...req.body } as Record<string, unknown>;
  if ('project' in updates) updates.project = toObjectId(updates.project as string);
  if ('client' in updates) updates.client = toObjectId(updates.client as string);
  Object.assign(document, updates);
  document.updatedBy = req.user?.id as never;
  await document.save();
  queueSync('Documents', document.toObject());
  ok(res, document, 'Document updated');
}));

documentsRouter.get('/:id/download', authorize('documents.read'), authorizeAny('documents.download', 'documents.read'), asyncHandler(async (req, res) => {
  const document = await Document.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'documents'));
  if (!document || !canDownloadDocument(req, document)) throw ApiError.notFound('Document not found');
  if (!document.path) {
    if (document.externalUrl) return res.redirect(document.externalUrl);
    throw ApiError.notFound('File not found');
  }
  const fullPath = resolveUploadPath(document.path);
  if (!fullPath || !fs.existsSync(fullPath)) throw ApiError.notFound('File not found on disk');
  document.downloads += 1;
  await document.save({ validateBeforeSave: false });
  setSafeDownloadHeaders(res, safeContentType(document.mimeType, document.path), document.originalName);
  fs.createReadStream(fullPath).pipe(res);
}));

documentsRouter.delete('/:id', authorize('documents.delete'), asyncHandler(async (req, res) => {
  const document = await Document.findOne(scoped(req, { _id: req.params.id }, 'documents'));
  if (!document) throw ApiError.notFound('Document not found');
  document.deletedAt = new Date();
  await document.save({ validateBeforeSave: false });
  ok(res, { deleted: true }, 'Document deleted');
}));
