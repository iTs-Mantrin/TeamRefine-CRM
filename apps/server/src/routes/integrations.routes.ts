import { Router, type Request } from 'express';
import { z } from 'zod';
import { PERMISSIONS, type SheetName } from '@teamrefine/shared';
import { env } from '../config/env';
import { apiKeyAuth, protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { sheetsStatus, syncAll, upsertRecord, type SheetsScope } from '../services/sheets';
import { emailConfigured } from '../services/email';
import { Lead } from '../models/Lead';
import { IntegrationApiKey } from '../models/IntegrationApiKey';
import { WebhookEndpoint } from '../models/WebhookEndpoint';
import { WebhookDelivery } from '../models/WebhookDelivery';
import { recordAudit } from '../services/audit';
import { encryptSecret, generateApiKey, generateSigningSecret, hashApiKey, recordInboundWebhook, sendWebhookTest, validateWebhookUrl } from '../services/webhooks';
import { notifyAdmins } from '../services/notification';
import { getPagination, paginate } from '../utils/pagination';
import { dataScopeFilter, workspaceFilter } from '../services/rbac';

export const integrationsRouter = Router();

const EVENTS = [
  '*',
  'Lead.create', 'Lead.update', 'Lead.delete', 'Lead.convert',
  'Client.create', 'Client.update', 'Client.delete',
  'Project.create', 'Project.update', 'Project.delete',
  'Task.create', 'Task.update', 'Task.delete',
  'Milestone.create', 'Milestone.update', 'Milestone.delete',
  'Quotation.create', 'Quotation.update', 'Quotation.delete',
  'Payment.create', 'Payment.update', 'Payment.delete',
  'Document.create', 'Document.update', 'Document.delete',
  'PortalAccess.create', 'PortalAccess.update', 'PortalAccess.portal',
] as const;

const keySchema = z.object({
  name: z.string().trim().min(2).max(100),
  permissions: z.array(z.string()).min(1).max(PERMISSIONS.length),
  expiresAt: z.coerce.date().optional(),
});

const endpointSchema = z.object({
  name: z.string().trim().min(2).max(100),
  url: z.string().url().max(2048),
  events: z.array(z.enum(EVENTS)).min(1).max(EVENTS.length),
  isActive: z.boolean().optional(),
});

const endpointUpdateSchema = endpointSchema.partial();

function publicKey(key: InstanceType<typeof IntegrationApiKey>) {
  return {
    id: String(key._id),
    name: key.name,
    keyPrefix: key.keyPrefix,
    permissions: key.permissions,
    lastUsedAt: key.lastUsedAt,
    expiresAt: key.expiresAt,
    revokedAt: key.revokedAt,
    createdAt: key.createdAt,
  };
}

function publicEndpoint(endpoint: InstanceType<typeof WebhookEndpoint>) {
  return {
    id: String(endpoint._id),
    name: endpoint.name,
    url: endpoint.url,
    events: endpoint.events,
    isActive: endpoint.isActive,
    lastDeliveryAt: endpoint.lastDeliveryAt,
    lastStatus: endpoint.lastStatus,
    failureCount: endpoint.failureCount,
    createdAt: endpoint.createdAt,
    updatedAt: endpoint.updatedAt,
  };
}

function assertAllowedKeyPermissions(requestPermissions: string[], requested: string[]) {
  const invalid = requested.filter((permission) => !PERMISSIONS.includes(permission as never));
  if (invalid.length) throw ApiError.badRequest(`Unknown permission: ${invalid.join(', ')}`);
  if (!requestPermissions.includes('*')) {
    const unauthorized = requested.filter((permission) => !requestPermissions.includes(permission));
    if (unauthorized.length) throw ApiError.forbidden(`You cannot grant permissions you do not hold: ${unauthorized.join(', ')}`);
  }
}

function scoped(req: Request, filter: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), workspaceFilter(req.user)] };
}

function sheetsScope(req: Request): SheetsScope {
  return (module) => dataScopeFilter(req.user, module);
}

function scopedLead(req: Request, id: string): Record<string, unknown> {
  return {
    _id: id,
    deletedAt: null,
    $and: [dataScopeFilter(req.user, 'leads')],
  };
}

// An application's inbound requests are authenticated exclusively with an API key.
// Keep this route before the router-wide admin authentication below.
integrationsRouter.post('/inbound/:event', apiKeyAuth, authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const event = String(req.params.event ?? '').trim();
  if (!/^[a-zA-Z0-9._-]{2,100}$/.test(event)) throw ApiError.badRequest('Event name may only contain letters, numbers, dots, underscores, and hyphens');
  await recordInboundWebhook(event, req.body && typeof req.body === 'object' ? req.body : { value: req.body }, req.originalUrl, req.user?.workspaceId);
  await recordAudit({
    entity: 'Integration', entityId: req.user!.apiKeyId ?? 'api-key', action: 'create', req,
    changes: [{ field: 'inboundEvent', current: event }],
  });
  await notifyAdmins({ type: 'Integration', title: 'Inbound application event', message: `${req.user!.name} sent ${event}.`, entity: 'Integration', entityId: req.user!.apiKeyId });
  created(res, { received: true, event }, 'Inbound event received');
}));

integrationsRouter.use(protect);

integrationsRouter.get('/hub/status', authorize('integrations.read'), authorizeAny('security.view', 'security.read', 'integrations.read'), asyncHandler(async (req, res) => {
  const [apiKeys, endpoints, deliveries] = await Promise.all([
    IntegrationApiKey.countDocuments(scoped(req, { revokedAt: null, deletedAt: null })),
    WebhookEndpoint.countDocuments(scoped(req, { isActive: true, deletedAt: null })),
    WebhookDelivery.countDocuments(scoped(req, { direction: 'outbound', status: 'failed', createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } })),
  ]);
  ok(res, { apiKeys, activeEndpoints: endpoints, failedDeliveriesLast24Hours: deliveries, events: EVENTS });
}));

integrationsRouter.get('/hub/events', authorize('integrations.read'), authorizeAny('security.view', 'security.read', 'integrations.read'), asyncHandler(async (_req, res) => ok(res, EVENTS)));

integrationsRouter.get('/hub/api-keys', authorize('integrations.read'), authorizeAny('security.view', 'security.read', 'integrations.read'), asyncHandler(async (req, res) => {
  const keys = await IntegrationApiKey.find(scoped(req, { deletedAt: null })).sort({ createdAt: -1 }).lean();
  ok(res, keys.map((key) => ({ ...key, id: String(key._id), keyHash: undefined, _id: undefined, __v: undefined })));
}));

integrationsRouter.post('/hub/api-keys', authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const data = keySchema.parse(req.body);
  assertAllowedKeyPermissions(req.user!.permissions, data.permissions);
  if (data.expiresAt && data.expiresAt <= new Date()) throw ApiError.badRequest('Expiry must be in the future');
  const rawKey = generateApiKey();
  const key = await IntegrationApiKey.create({
    name: data.name,
    keyPrefix: rawKey.slice(0, 16),
    keyHash: hashApiKey(rawKey),
    permissions: data.permissions,
    expiresAt: data.expiresAt,
    workspaceId: req.user?.workspaceId,
    createdBy: req.user!.id,
  });
  await recordAudit({ entity: 'IntegrationApiKey', entityId: String(key._id), action: 'create', req, changes: [{ field: 'permissions', current: data.permissions }] });
  created(res, { apiKey: publicKey(key), rawKey }, 'API key created. Copy it now; it will not be shown again.');
}));

integrationsRouter.post('/hub/api-keys/:id/revoke', authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const key = await IntegrationApiKey.findOne(scoped(req, { _id: req.params.id, deletedAt: null }));
  if (!key) throw ApiError.notFound('API key not found');
  key.revokedAt = new Date();
  await key.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'IntegrationApiKey', entityId: String(key._id), action: 'update', req, changes: [{ field: 'revoked', current: true }] });
  ok(res, { revoked: true }, 'API key revoked');
}));

integrationsRouter.get('/hub/webhooks', authorize('integrations.read'), authorizeAny('security.view', 'security.read', 'integrations.read'), asyncHandler(async (req, res) => {
  const endpoints = await WebhookEndpoint.find(scoped(req, { deletedAt: null })).sort({ createdAt: -1 });
  ok(res, endpoints.map(publicEndpoint));
}));

integrationsRouter.post('/hub/webhooks', authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const data = endpointSchema.parse(req.body);
  if (!(await validateWebhookUrl(data.url))) throw ApiError.badRequest('Webhook URL is not allowed');
  const signingSecret = generateSigningSecret();
  const endpoint = await WebhookEndpoint.create({
    ...data,
    isActive: data.isActive ?? true,
    secretEncrypted: encryptSecret(signingSecret),
    workspaceId: req.user?.workspaceId,
    createdBy: req.user!.id,
  });
  await recordAudit({ entity: 'WebhookEndpoint', entityId: String(endpoint._id), action: 'create', req, changes: [{ field: 'events', current: endpoint.events }] });
  created(res, { webhook: publicEndpoint(endpoint), signingSecret }, 'Webhook created. Copy the signing secret now; it will not be shown again.');
}));

integrationsRouter.put('/hub/webhooks/:id', authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const data = endpointUpdateSchema.parse(req.body);
  if (data.url && !(await validateWebhookUrl(data.url))) throw ApiError.badRequest('Webhook URL is not allowed');
  const endpoint = await WebhookEndpoint.findOne(scoped(req, { _id: req.params.id, deletedAt: null }));
  if (!endpoint) throw ApiError.notFound('Webhook endpoint not found');
  Object.assign(endpoint, data);
  endpoint.updatedBy = req.user!.id as never;
  await endpoint.save();
  await recordAudit({ entity: 'WebhookEndpoint', entityId: String(endpoint._id), action: 'update', req });
  ok(res, publicEndpoint(endpoint), 'Webhook updated');
}));

integrationsRouter.post('/hub/webhooks/:id/regenerate-secret', authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const endpoint = await WebhookEndpoint.findOne(scoped(req, { _id: req.params.id, deletedAt: null }));
  if (!endpoint) throw ApiError.notFound('Webhook endpoint not found');
  const signingSecret = generateSigningSecret();
  endpoint.secretEncrypted = encryptSecret(signingSecret);
  await endpoint.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'WebhookEndpoint', entityId: String(endpoint._id), action: 'update', req, changes: [{ field: 'signingSecret', current: 'regenerated' }] });
  ok(res, { signingSecret }, 'Signing secret regenerated. Copy it now; it will not be shown again.');
}));

integrationsRouter.post('/hub/webhooks/:id/test', authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const endpoint = await WebhookEndpoint.findOne(scoped(req, { _id: req.params.id, deletedAt: null }));
  if (!endpoint) throw ApiError.notFound('Webhook endpoint not found');
  await sendWebhookTest(String(endpoint._id));
  ok(res, { tested: true }, 'Test delivery completed. Check delivery history for details.');
}));

integrationsRouter.delete('/hub/webhooks/:id', authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const endpoint = await WebhookEndpoint.findOne(scoped(req, { _id: req.params.id, deletedAt: null }));
  if (!endpoint) throw ApiError.notFound('Webhook endpoint not found');
  endpoint.deletedAt = new Date();
  endpoint.isActive = false;
  await endpoint.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'WebhookEndpoint', entityId: String(endpoint._id), action: 'delete', req });
  ok(res, { deleted: true }, 'Webhook deleted');
}));

integrationsRouter.get('/hub/deliveries', authorize('integrations.read'), authorizeAny('security.view', 'security.read', 'integrations.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = scoped(req);
  if (req.query.endpoint) filter.endpoint = String(req.query.endpoint);
  if (req.query.direction) filter.direction = String(req.query.direction);
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.event) filter.event = String(req.query.event);
  const [deliveries, total] = await Promise.all([
    WebhookDelivery.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('endpoint', 'name url').lean(),
    WebhookDelivery.countDocuments(filter),
  ]);
  ok(res, paginate(deliveries, total, page, limit));
}));

integrationsRouter.get('/google/status', authorize('integrations.read'), authorizeAny('security.view', 'security.read', 'integrations.read'), asyncHandler(async (req, res) => {
  ok(res, await sheetsStatus(sheetsScope(req)));
}));

integrationsRouter.post('/google/sync', authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const sheet = String(req.body?.sheet ?? '') as SheetName;
  const id = String(req.body?.id ?? '');
  if (sheet && id) {
    const document = sheet === 'Leads'
      ? await Lead.findOne(scopedLead(req, id)).lean()
      : null;
    if (!document) throw ApiError.notFound('Record not found. Only leads support single-record sync via this endpoint.');
    const synced = await upsertRecord(sheet, document as Record<string, unknown>);
    ok(res, { sheet, id, synced }, synced ? 'Record synchronized' : 'Synchronization is disabled or failed');
    return;
  }
  const results = await syncAll(sheetsScope(req), req.user?.id);
  await recordAudit({ entity: 'Integration', entityId: 'google-sheets', action: 'sync', req, changes: [{ field: 'sheets', current: results.length }] });
  ok(res, results, 'Synchronization completed');
}));

integrationsRouter.post('/google/resync', authorize('integrations.write'), authorizeAny('security.configure', 'security.write', 'integrations.write'), asyncHandler(async (req, res) => {
  const results = await syncAll(sheetsScope(req), `manual-resync:${req.user?.id}`);
  await recordAudit({ entity: 'Integration', entityId: 'google-sheets', action: 'sync', req, changes: [{ field: 'resync', current: true }] });
  ok(res, results, 'Full resync completed');
}));

integrationsRouter.get('/email/status', authorize('integrations.read'), authorizeAny('security.view', 'security.read', 'integrations.read'), asyncHandler(async (_req, res) => {
  ok(res, { provider: env.EMAIL_PROVIDER, configured: emailConfigured(), from: env.EMAIL_FROM });
}));
