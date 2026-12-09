import { Router, type Request } from 'express';
import { z } from 'zod';
import { ENQUIRY_TYPES } from '@teamrefine/shared';
import { env } from '../config/env';
import { EnquiryLink, generateEnquiryToken, hashEnquiryToken } from '../models/EnquiryLink';
import { EnquirySubmission } from '../models/EnquirySubmission';
import { protect, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { recordAudit } from '../services/audit';
import { dataScopeFilter } from '../services/rbac';

export const enquiryLinksRouter = Router();
enquiryLinksRouter.use(protect);

const linkUrl = (token: string) => `${env.ENQUIRY_BASE_URL}/${token}`;

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

const createSchema = z.object({
  label: z.string().trim().max(120).optional(),
  description: z.string().trim().max(500).optional(),
  enquiryType: z.enum(ENQUIRY_TYPES).optional(),
  enquiryTypes: z.array(z.enum(ENQUIRY_TYPES)).max(ENQUIRY_TYPES.length).optional(),
  expiresAt: z.coerce.date().optional(),
});

const updateSchema = z.object({
  label: z.string().trim().max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  enquiryType: z.enum(ENQUIRY_TYPES).nullable().optional(),
  enquiryTypes: z.array(z.enum(ENQUIRY_TYPES)).max(ENQUIRY_TYPES.length).nullable().optional(),
  isActive: z.boolean().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
});

enquiryLinksRouter.get('/', authorize('leads.read'), asyncHandler(async (req, res) => {
  const links = await EnquiryLink.find(scoped(req, { deletedAt: null }, 'enquiryLinks'))
    .select('-tokenHash')
    .sort({ createdAt: -1 })
    .lean();
  ok(res, links);
}));

enquiryLinksRouter.post('/', authorize('leads.write'), validate(createSchema), asyncHandler(async (req, res) => {
  const token = generateEnquiryToken();
  const link = await EnquiryLink.create({
    tokenHash: hashEnquiryToken(token),
    label: req.body.label,
    description: req.body.description,
    enquiryType: req.body.enquiryType,
    enquiryTypes: req.body.enquiryTypes ?? [],
    expiresAt: req.body.expiresAt,
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'EnquiryLink', entityId: String(link._id), action: 'create', req });
  created(res, { link, token, url: linkUrl(token) }, 'Enquiry link created. Copy it now — the raw link is shown only once.');
}));

enquiryLinksRouter.get('/:id/submissions', authorize('leads.read'), asyncHandler(async (req, res) => {
  const link = await EnquiryLink.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'enquiryLinks'));
  if (!link) throw ApiError.notFound('Enquiry link not found');
  const submissions = await EnquirySubmission.find({ link: link._id })
    .populate('lead', 'leadId fullName email status')
    .sort({ createdAt: -1 })
    .lean();
  ok(res, submissions);
}));

enquiryLinksRouter.put('/:id', authorize('leads.write'), validate(updateSchema), asyncHandler(async (req, res) => {
  const link = await EnquiryLink.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'enquiryLinks'));
  if (!link) throw ApiError.notFound('Enquiry link not found');
  if ('label' in req.body) link.label = req.body.label;
  if ('description' in req.body) link.description = req.body.description ?? undefined;
  if ('enquiryType' in req.body) link.enquiryType = req.body.enquiryType ?? undefined;
  if ('enquiryTypes' in req.body) link.enquiryTypes = req.body.enquiryTypes ?? [];
  if ('isActive' in req.body) {
    link.isActive = req.body.isActive ?? true;
    if (link.isActive) link.revokedAt = undefined;
  }
  if ('expiresAt' in req.body) link.expiresAt = req.body.expiresAt ?? undefined;
  await link.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'EnquiryLink', entityId: String(link._id), action: 'update', req });
  ok(res, link, 'Enquiry link updated');
}));

enquiryLinksRouter.post('/:id/regenerate', authorize('leads.write'), asyncHandler(async (req, res) => {
  const link = await EnquiryLink.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'enquiryLinks'));
  if (!link) throw ApiError.notFound('Enquiry link not found');
  const token = generateEnquiryToken();
  link.tokenHash = hashEnquiryToken(token);
  link.isActive = true;
  link.revokedAt = undefined;
  link.lastAccessedAt = undefined;
  await link.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'EnquiryLink', entityId: String(link._id), action: 'portal', req, changes: [{ field: 'token', current: 'regenerated' }] });
  ok(res, { token, url: linkUrl(token) }, 'Enquiry link regenerated. The previous link is now revoked.');
}));

enquiryLinksRouter.delete('/:id', authorize('leads.write'), asyncHandler(async (req, res) => {
  const link = await EnquiryLink.findOne(scoped(req, { _id: req.params.id, deletedAt: null }, 'enquiryLinks'));
  if (!link) throw ApiError.notFound('Enquiry link not found');
  link.isActive = false;
  link.revokedAt = new Date();
  await link.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'EnquiryLink', entityId: String(link._id), action: 'portal', req, changes: [{ field: 'revoked', current: true }] });
  ok(res, { revoked: true }, 'Enquiry link revoked');
}));
