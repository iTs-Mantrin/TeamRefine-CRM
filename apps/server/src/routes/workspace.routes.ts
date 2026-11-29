import { Router } from 'express';
import { z } from 'zod';
import { DEFAULT_SETTINGS, WORKSPACE_PLANS } from '@teamrefine/shared';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { Setting } from '../models/Setting';
import { AdminUser } from '../models/AdminUser';
import { recordAudit } from '../services/audit';
import { assertCanAssignRole, requireActor } from '../services/rbac';
import { getOnboarding, getPlanDetails, getUsage, updateWorkspace } from '../services/workspace';

export const workspaceRouter = Router();
workspaceRouter.use(protect);

const workspaceUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  plan: z.enum(WORKSPACE_PLANS).optional(),
  locale: z.string().trim().min(2).max(20).optional(),
  onboardingComplete: z.boolean().optional(),
  featureFlags: z.record(z.boolean()).optional(),
  limits: z.record(z.number().nonnegative()).optional(),
  subscription: z.object({
    status: z.string().max(60).optional(),
    renewsAt: z.string().nullable().optional(),
  }).passthrough().optional(),
});

const planSchema = z.object({ plan: z.enum(WORKSPACE_PLANS) });
const transferSchema = z.object({ userId: z.string().trim().min(1) });

function parseBody<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    throw ApiError.badRequest('Validation failed', result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })));
  }
  return result.data;
}

workspaceRouter.get('/', authorize('workspaces.read'), authorizeAny('workspaces.view', 'workspaceSettings.view', 'workspaces.read'), asyncHandler(async (_req, res) => {
  const [setting, usage] = await Promise.all([
    Setting.findOne({ key: 'main' }).lean(),
    getUsage(),
  ]);
  ok(res, {
    workspace: { ...DEFAULT_SETTINGS.workspace, ...(setting?.workspace ?? {}) },
    subscription: { ...DEFAULT_SETTINGS.subscription, ...(setting?.subscription ?? {}) },
    featureFlags: { ...DEFAULT_SETTINGS.featureFlags, ...(setting?.featureFlags ?? {}) },
    limits: { ...DEFAULT_SETTINGS.limits, ...(setting?.limits ?? {}) },
    usage,
  });
}));

workspaceRouter.put('/', authorize('workspaces.write'), authorizeAny('workspaces.configure', 'workspaceSettings.configure', 'workspaces.write'), asyncHandler(async (req, res) => {
  const input = parseBody(workspaceUpdateSchema, req.body);
  ok(res, await updateWorkspace(input, req), 'Workspace updated');
}));

workspaceRouter.get('/usage', authorize('workspaces.read'), authorizeAny('workspaces.view', 'workspaces.read'), asyncHandler(async (_req, res) => {
  ok(res, await getUsage());
}));

workspaceRouter.get('/onboarding', authorize('workspaces.read'), authorizeAny('workspaces.view', 'workspaceSettings.view', 'workspaces.read'), asyncHandler(async (_req, res) => {
  ok(res, await getOnboarding());
}));

workspaceRouter.post('/onboarding/complete', authorize('workspaces.write'), authorizeAny('workspaceSettings.configure', 'workspaces.write'), asyncHandler(async (req, res) => {
  await updateWorkspace({ onboardingComplete: true }, req);
  ok(res, await getOnboarding(), 'Onboarding completed');
}));

workspaceRouter.get('/billing', authorize('billing.read'), authorizeAny('billing.view', 'billing.read'), asyncHandler(async (_req, res) => {
  ok(res, await getPlanDetails());
}));

workspaceRouter.post('/billing/plan', authorize('billing.write'), authorizeAny('billing.manage', 'billing.write'), asyncHandler(async (req, res) => {
  const { plan } = parseBody(planSchema, req.body);
  await updateWorkspace({ plan }, req);
  ok(res, await getPlanDetails(plan), 'Plan updated');
}));

workspaceRouter.post('/transfer-ownership', authorizeAny('workspaces.transfer', 'workspaces.write'), asyncHandler(async (req, res) => {
  const actor = requireActor(req.user);
  const { userId } = parseBody(transferSchema, req.body);
  assertCanAssignRole(actor, { name: 'Owner', isSystem: true, protected: true, permissions: [] });
  if (userId === actor.id) throw ApiError.badRequest('You are already the workspace owner');

  const [target, ownerCount] = await Promise.all([
    AdminUser.findOne({ _id: userId, deletedAt: null, isActive: true }),
    AdminUser.countDocuments({ role: 'Owner', deletedAt: null, isActive: true }),
  ]);
  if (!target) throw ApiError.notFound('Active team member not found');
  if (target.role === 'Owner') throw ApiError.conflict('This member is already an owner');
  if (ownerCount < 1) throw ApiError.conflict('No active workspace owner exists');

  const previousRole = actor.role;
  const previousTargetRole = target.role;
  if (previousRole !== 'Owner') throw ApiError.forbidden('Only the workspace owner can transfer ownership');

  await AdminUser.findByIdAndUpdate(actor.id, { role: 'Admin', permissions: [] });
  await AdminUser.findByIdAndUpdate(target.id, { role: 'Owner', permissions: [] });

  await recordAudit({
    entity: 'Workspace',
    entityId: 'main',
    action: 'assign',
    req,
    target: target.id,
    changes: [
      { field: 'owner', previous: actor.id, current: target.id },
      { field: 'previousOwnerRole', previous: 'Owner', current: 'Admin' },
      { field: 'newOwnerRole', previous: previousTargetRole, current: 'Owner' },
    ],
    metadata: { type: 'ownership_transfer', previousOwnerId: actor.id, newOwnerId: target.id },
  });

  ok(res, { ownerId: target.id }, 'Workspace ownership transferred');
}));
