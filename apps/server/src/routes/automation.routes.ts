import { Router, type Request } from 'express';
import { z } from 'zod';
import { AUTOMATION_ACTIONS, AUTOMATION_TRIGGERS, type AutomationRuleDto } from '@teamrefine/shared';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { workspaceFilter } from '../services/rbac';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { nextId } from '../utils/idGenerator';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex } from '../utils/query';
import { AutomationRule } from '../models/AutomationRule';
import { recordAudit, diffObjects } from '../services/audit';
import { evaluateLeadScore, findMatchingRules, slaAlerts, stageTasks } from '../services/automation';

export const automationRouter = Router();
automationRouter.use(protect);

function scoped(req: Request, filter: Record<string, unknown>): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), workspaceFilter(req.user)] };
}

const ruleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(1000).optional(),
  trigger: z.enum(AUTOMATION_TRIGGERS),
  conditions: z.record(z.any()).default({}),
  actions: z.array(z.object({
    type: z.enum(AUTOMATION_ACTIONS),
    value: z.string().max(2000).optional(),
  })).min(1),
  isActive: z.boolean().default(true),
  priority: z.number().int().min(-100).max(100).default(0),
});

const payloadSchema = z.record(z.any()).default({});

function parseBody<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw ApiError.badRequest('Validation failed', result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })));
  }
  return result.data;
}

automationRouter.get('/', authorize('automation.read'), authorizeAny('automation.view', 'automation.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { deletedAt: null };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.$or = [{ name: regex }, { description: regex }];
  if (req.query.trigger) filter.trigger = String(req.query.trigger);
  if (req.query.isActive === 'true' || req.query.isActive === 'false') filter.isActive = req.query.isActive === 'true';
  const scopedFilter = scoped(req, filter);
  const [rules, total] = await Promise.all([
    AutomationRule.find(scopedFilter).sort(getSort(req.query, 'priority')).skip(skip).limit(limit).lean(),
    AutomationRule.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(rules, total, page, limit));
}));

automationRouter.get('/:id', authorize('automation.read'), authorizeAny('automation.view', 'automation.read'), asyncHandler(async (req, res) => {
  const rule = await AutomationRule.findOne(scoped(req, { _id: req.params.id, deletedAt: null }));
  if (!rule) throw ApiError.notFound('Automation rule not found');
  ok(res, rule);
}));

automationRouter.post('/', authorize('automation.write'), authorizeAny('automation.manage', 'automation.write'), asyncHandler(async (req, res) => {
  const data = parseBody(ruleSchema, req.body);
  const rule = await AutomationRule.create({
    ...data,
    ruleId: await nextId('AUTOM'),
    createdBy: req.user?.id,
    updatedBy: req.user?.id,
  });
  await recordAudit({
    entity: 'AutomationRule', entityId: rule.ruleId, action: 'create', req,
    changes: [{ field: 'trigger', current: rule.trigger }, { field: 'actions', current: rule.actions }],
  });
  created(res, rule, 'Automation rule created');
}));

automationRouter.put('/:id', authorize('automation.write'), authorizeAny('automation.manage', 'automation.write'), asyncHandler(async (req, res) => {
  const data = parseBody(ruleSchema.partial(), req.body);
  const rule = await AutomationRule.findOne(scoped(req, { _id: req.params.id, deletedAt: null }));
  if (!rule) throw ApiError.notFound('Automation rule not found');
  const before = rule.toObject();
  Object.assign(rule, data);
  rule.updatedBy = req.user?.id as never;
  await rule.save();
  await recordAudit({
    entity: 'AutomationRule', entityId: rule.ruleId, action: 'update', req,
    changes: diffObjects(before, rule.toObject()),
  });
  ok(res, rule, 'Automation rule updated');
}));

automationRouter.post('/:id/toggle', authorize('automation.write'), authorizeAny('automation.manage', 'automation.write'), asyncHandler(async (req, res) => {
  const rule = await AutomationRule.findOne(scoped(req, { _id: req.params.id, deletedAt: null }));
  if (!rule) throw ApiError.notFound('Automation rule not found');
  const previous = rule.isActive;
  rule.isActive = !rule.isActive;
  rule.updatedBy = req.user?.id as never;
  await rule.save();
  await recordAudit({
    entity: 'AutomationRule', entityId: rule.ruleId, action: 'update', req,
    changes: [{ field: 'isActive', previous, current: rule.isActive }],
  });
  ok(res, rule, `Automation rule ${rule.isActive ? 'enabled' : 'disabled'}`);
}));

automationRouter.delete('/', authorize('automation.write'), authorizeAny('automation.manage', 'automation.write'), asyncHandler(async (req, res) => {
  const { id } = parseBody(z.object({ id: z.string().min(1) }), { id: req.body?.id ?? req.query.id });
  const rule = await AutomationRule.findOne(scoped(req, { _id: id, deletedAt: null }));
  if (!rule) throw ApiError.notFound('Automation rule not found');
  rule.deletedAt = new Date();
  rule.isActive = false;
  rule.updatedBy = req.user?.id as never;
  await rule.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'AutomationRule', entityId: rule.ruleId, action: 'delete', req });
  ok(res, { deleted: true }, 'Automation rule deleted');
}));

automationRouter.post('/preview', authorize('automation.read'), authorizeAny('automation.view', 'automation.read'), asyncHandler(async (req, res) => {
  const { event, payload } = parseBody(z.object({
    event: z.enum(AUTOMATION_TRIGGERS),
    payload: payloadSchema,
  }), req.body);
  const rules = await findMatchingRules(event, payload);
  const matches: AutomationRuleDto[] = rules.map((rule) => ({
    id: String(rule._id),
    name: rule.name,
    trigger: rule.trigger,
    actions: rule.actions,
    isActive: rule.isActive,
  }));
  ok(res, { event, matches, count: matches.length });
}));

automationRouter.post('/lead-score', authorize('automation.read'), authorizeAny('automation.view', 'automation.read'), asyncHandler(async (req, res) => {
  const lead = parseBody(payloadSchema, req.body);
  ok(res, evaluateLeadScore(lead));
}));

automationRouter.post('/sla-alerts', authorize('automation.read'), authorizeAny('automation.view', 'automation.read'), asyncHandler(async (_req, res) => {
  ok(res, await slaAlerts());
}));

automationRouter.post('/stage-tasks', authorize('automation.write'), authorizeAny('automation.manage', 'automation.write'), asyncHandler(async (req, res) => {
  const { stage, entityId } = parseBody(z.object({
    stage: z.string().trim().min(2).max(80),
    entityId: z.string().min(1),
  }), req.body);
  created(res, await stageTasks(stage, entityId), 'Stage tasks created');
}));
