import { Router, type Request } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { PortalAccess, PORTAL_SECTIONS, generatePortalToken, hashPortalToken } from '../models/PortalAccess';
import { Project } from '../models/Project';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { dataScopeFilter } from '../services/rbac';
import { validate } from '../middleware/validate';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { toObjectId } from '../utils/query';
import { recordAudit } from '../services/audit';
import { notify } from '../services/notification';
import { getMainSettingLean } from '../services/settings';

export const portalAccessRouter = Router();
portalAccessRouter.use(protect);

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

const portalUrl = (token: string) => `${env.PORTAL_BASE_URL}/${token}`;

const createSchema = z.object({
  project: z.string().min(1),
  label: z.string().optional(),
  expiresAt: z.coerce.date().optional(),
  allowedSections: z.array(z.enum(PORTAL_SECTIONS)).default([...PORTAL_SECTIONS]),
});

const updateSchema = z.object({
  label: z.string().optional(),
  isActive: z.boolean().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  allowedSections: z.array(z.enum(PORTAL_SECTIONS)).optional(),
});

portalAccessRouter.get('/', authorize('portal.read'), authorizeAny('portal.view', 'portal.read'), asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = { deletedAt: null };
  if (req.query.project) filter.project = toObjectId(String(req.query.project)) ?? '';
  if (req.query.client) filter.client = toObjectId(String(req.query.client)) ?? '';
  const portals = await PortalAccess.find(scoped(req, filter, 'portal'))
    .select('-tokenHash')
    .populate('project', 'projectId name status progress')
    .populate('client', 'clientId name company email')
    .sort({ createdAt: -1 })
    .lean();
  ok(res, portals.map((p) => ({ ...p, portalUrl: `${env.PORTAL_BASE_URL}/[redacted]` })));
}));

portalAccessRouter.get('/:id', authorize('portal.read'), authorizeAny('portal.view', 'portal.read'), asyncHandler(async (req, res) => {
  const portal = await PortalAccess.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'portal')).select('-tokenHash').populate('project', 'projectId name').populate('client', 'clientId name');
  if (!portal) throw ApiError.notFound('Portal not found');
  ok(res, portal);
}));

portalAccessRouter.post('/', authorize('portal.write'), authorizeAny('portal.manage', 'portal.write'), validate(createSchema), asyncHandler(async (req, res) => {
  const project = await Project.findOne(scoped(req, { _id: req.body.project, deletedAt: null }, 'projects'));
  if (!project) throw ApiError.notFound('Project not found');
  const existing = await PortalAccess.findOne(scoped(req, { project: project._id, isActive: true }, 'portal'));
  if (existing) throw ApiError.conflict('An active portal already exists for this project. Regenerate or revoke it instead.');
  let expiresAt = req.body.expiresAt as Date | undefined;
  if (!expiresAt) {
    const setting = await getMainSettingLean();
    const days = Number((setting.portalSettings as Record<string, unknown> | undefined)?.defaultExpiryDays ?? 0);
    if (Number.isFinite(days) && days > 0) expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }
  const token = generatePortalToken();
  const portal = await PortalAccess.create({
    project: project._id,
    client: project.client,
    tokenHash: hashPortalToken(token),
    label: req.body.label,
    expiresAt,
    allowedSections: req.body.allowedSections,
    workspaceId: req.user?.workspaceId,
    createdBy: req.user?.id,
  });
  project.portalAccess = portal._id as never;
  await project.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'PortalAccess', entityId: String(portal._id), action: 'create', req });
  created(res, { portal, token, url: portalUrl(token) }, 'Portal link created. Copy it now — the raw token is shown only once.');
}));

portalAccessRouter.post('/:id/regenerate', authorize('portal.write'), authorizeAny('portal.manage', 'portal.write'), asyncHandler(async (req, res) => {
  const portal = await PortalAccess.findOne(scoped(req, { _id: req.params.id }, 'portal'));
  if (!portal) throw ApiError.notFound('Portal not found');
  const token = generatePortalToken();
  portal.tokenHash = hashPortalToken(token);
  portal.isActive = true;
  portal.revokedAt = undefined;
  portal.accessCount = 0;
  await portal.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'PortalAccess', entityId: String(portal._id), action: 'portal', req, changes: [{ field: 'token', current: 'regenerated' }] });
  await notify({ type: 'Portal Access', title: 'Portal link regenerated', message: 'Your client portal link has been replaced. Contact your project manager for the new link.', audience: 'client', portalAccessId: String(portal._id), clientId: String(portal.client) });
  ok(res, { token, url: portalUrl(token) }, 'Portal link regenerated. The previous link is now revoked.');
}));

portalAccessRouter.put('/:id', authorize('portal.write'), authorizeAny('portal.manage', 'portal.write'), validate(updateSchema), asyncHandler(async (req, res) => {
  const portal = await PortalAccess.findOne(scoped(req, { _id: req.params.id }, 'portal'));
  if (!portal) throw ApiError.notFound('Portal not found');
  Object.assign(portal, req.body);
  await portal.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'PortalAccess', entityId: String(portal._id), action: 'update', req });
  ok(res, { id: String(portal._id), ...req.body }, 'Portal settings updated');
}));

portalAccessRouter.post('/:id/toggle', authorize('portal.write'), authorizeAny('portal.manage', 'portal.write'), asyncHandler(async (req, res) => {
  const portal = await PortalAccess.findOne(scoped(req, { _id: req.params.id }, 'portal'));
  if (!portal) throw ApiError.notFound('Portal not found');
  portal.isActive = req.body?.isActive ?? !portal.isActive;
  await portal.save({ validateBeforeSave: false });
  ok(res, { isActive: portal.isActive }, portal.isActive ? 'Portal enabled' : 'Portal disabled');
}));

portalAccessRouter.delete('/:id', authorize('portal.write'), authorizeAny('portal.manage', 'portal.write'), asyncHandler(async (req, res) => {
  const portal = await PortalAccess.findOne(scoped(req, { _id: req.params.id }, 'portal'));
  if (!portal) throw ApiError.notFound('Portal not found');
  portal.isActive = false;
  portal.revokedAt = new Date();
  await portal.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'PortalAccess', entityId: String(portal._id), action: 'portal', req, changes: [{ field: 'revoked', current: true }] });
  ok(res, { revoked: true }, 'Portal link revoked');
}));
