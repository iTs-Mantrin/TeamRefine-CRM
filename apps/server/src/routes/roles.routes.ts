import crypto from 'crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  DATA_SCOPES,
  PERMISSIONS,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  ROLE_CATEGORIES,
  ROLE_DEFINITIONS,
  SENSITIVE_PERMISSIONS,
} from '@teamrefine/shared';
import { AdminUser } from '../models/AdminUser';
import { Role as RoleModel } from '../models/Role';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex } from '../utils/query';
import { diffObjects, recordAudit } from '../services/audit';
import { assertCanAssignRole, assertCanGrantPermissions, assertCanManageRole, workspaceFilter } from '../services/rbac';

export const rolesRouter = Router();
rolesRouter.use(protect);

const permissionSchema = z.string().refine((value) => (PERMISSIONS as readonly string[]).includes(value), 'Invalid permission');
const scopeSchema = z.record(z.string(), z.enum(DATA_SCOPES));

const roleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).default(''),
  responsibilities: z.string().trim().max(1000).default(''),
  category: z.enum(ROLE_CATEGORIES).default('Custom'),
  templateName: z.string().trim().optional(),
  permissions: z.array(permissionSchema).default([]),
  dataScopes: scopeSchema.default({}),
});

const roleUpdateSchema = roleSchema.partial().omit({ templateName: true });

const assignSchema = z.object({ userId: z.string().min(1) });

const roleSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

const sensitive = (permissions: readonly string[]) => permissions.filter((permission) => SENSITIVE_PERMISSIONS.has(permission));

function resolveDefinition(name?: string) {
  return ROLE_DEFINITIONS.find((definition) => definition.name === name);
}

function roleFilter(req: Request, filter: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), workspaceFilter(req.user)] };
}

function assignedCount(name: string, req: Request) {
  return AdminUser.countDocuments(roleFilter(req, { role: name, deletedAt: null }));
}

async function roleResponse(role: InstanceType<typeof RoleModel>, req: Request) {
  return {
    id: String(role._id),
    roleId: role.roleId,
    name: role.name,
    description: role.description,
    responsibilities: role.responsibilities,
    category: role.category,
    permissions: role.permissions,
    dataScopes: role.dataScopes,
    isSystem: role.isSystem,
    protected: role.protected,
    isActive: role.isActive,
    assignedCount: await assignedCount(role.name, req),
    createdAt: role.createdAt,
    updatedAt: role.updatedAt,
  };
}

rolesRouter.get('/', authorizeAny('roles.read', 'team.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { deletedAt: null };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.$or = [{ name: regex }, { description: regex }, { category: regex }];
  if (req.query.category) filter.category = req.query.category;
  if (typeof req.query.system === 'string') filter.isSystem = req.query.system === 'true';
  const [roles, total] = await Promise.all([
    RoleModel.find(roleFilter(req, filter)).sort(getSort(req.query, 'name')).skip(skip).limit(limit).lean(),
    RoleModel.countDocuments(roleFilter(req, filter)),
  ]);
  const rows = await Promise.all(roles.map(async (role) => {
    const count = await assignedCount(role.name, req);
    return { ...role, id: String(role._id), assignedCount: count };
  }));
  ok(res, paginate(rows, total, page, limit));
}));

rolesRouter.get('/templates', authorizeAny('roles.read', 'team.read'), asyncHandler(async (_req, res) => {
  ok(res, ROLE_DEFINITIONS.map((definition) => ({
    ...definition,
    assignedCount: undefined,
  })));
}));

rolesRouter.get('/matrix', authorizeAny('roles.read', 'team.read'), asyncHandler(async (_req, res) => {
  ok(res, {
    modules: PERMISSION_MODULES,
    actions: PERMISSION_ACTIONS,
    permissions: PERMISSIONS,
    sensitive: Array.from(SENSITIVE_PERMISSIONS),
    scopes: DATA_SCOPES,
    categories: ROLE_CATEGORIES,
  });
}));

rolesRouter.get('/:id', authorizeAny('roles.read', 'team.read'), asyncHandler(async (req, res) => {
  const role = await RoleModel.findOne(roleFilter(req, { _id: req.params.id, deletedAt: null }));
  if (!role) throw ApiError.notFound('Role not found');
  ok(res, await roleResponse(role, req));
}));

rolesRouter.get('/:id/assignments', authorizeAny('roles.read', 'team.read'), asyncHandler(async (req, res) => {
  const role = await RoleModel.findOne(roleFilter(req, { _id: req.params.id, deletedAt: null }));
  if (!role) throw ApiError.notFound('Role not found');
  const members = await AdminUser.find(roleFilter(req, { role: role.name, deletedAt: null }))
    .select('-passwordHash -passwordResetTokenHash -passwordResetExpires -tokenHash')
    .sort({ name: 1 })
    .lean();
  ok(res, members.map((member) => ({ ...member, id: String(member._id) })));
}));

rolesRouter.post('/', authorize('roles.write'), validate(roleSchema), asyncHandler(async (req, res) => {
  const data = req.body as z.infer<typeof roleSchema>;
  const template = resolveDefinition(data.templateName);
  const permissions = data.permissions.length ? data.permissions : template?.permissions ?? [];
  const dataScopes = Object.keys(data.dataScopes).length ? data.dataScopes : template?.dataScopes ?? {};
  assertCanGrantPermissions(req.user, permissions);
  if (await RoleModel.exists(roleFilter(req, { name: data.name, deletedAt: null }))) throw ApiError.conflict('A role with this name already exists');
  if (ROLE_DEFINITIONS.some((definition) => definition.name === data.name)) throw ApiError.conflict('Use a built-in role instead of creating a duplicate name');

  const role = await RoleModel.create({
    roleId: `role-${roleSlug(data.name)}-${crypto.randomBytes(3).toString('hex')}`,
    name: data.name,
    description: data.description,
    responsibilities: data.responsibilities,
    category: data.category,
    permissions,
    dataScopes,
    isSystem: false,
    protected: false,
    isActive: true,
    workspaceId: req.user?.workspaceId,
    createdBy: req.user?.id,
  });
  await recordAudit({
    entity: 'Role', entityId: String(role._id), action: 'create', req, target: role.name,
    metadata: { permissions, sensitivePermissions: sensitive(permissions), dataScopes },
  });
  created(res, await roleResponse(role, req), 'Role created');
}));

rolesRouter.put('/:id', authorize('roles.write'), validate(roleUpdateSchema), asyncHandler(async (req, res) => {
  const role = await RoleModel.findOne(roleFilter(req, { _id: req.params.id, deletedAt: null }));
  if (!role) throw ApiError.notFound('Role not found');
  assertCanManageRole(req.user, role);
  const data = req.body as z.infer<typeof roleUpdateSchema>;
  const before = role.toObject();

  if (data.name && data.name !== role.name) {
    if (role.isSystem) throw ApiError.forbidden('Built-in role names cannot be changed');
    if (ROLE_DEFINITIONS.some((definition) => definition.name === data.name)) throw ApiError.conflict('A built-in role already uses this name');
    if (await RoleModel.exists(roleFilter(req, { name: data.name, deletedAt: null, _id: { $ne: role._id } }))) throw ApiError.conflict('A role with this name already exists');
    role.name = data.name;
    await AdminUser.updateMany(roleFilter(req, { role: before.name }), { $set: { role: data.name } });
  }
  if (data.permissions !== undefined) {
    assertCanGrantPermissions(req.user, data.permissions);
    role.permissions = data.permissions;
  }
  if (data.description !== undefined) role.description = data.description;
  if (data.responsibilities !== undefined) role.responsibilities = data.responsibilities;
  if (data.category !== undefined) role.category = data.category;
  if (data.dataScopes !== undefined) role.dataScopes = data.dataScopes;
  await role.save();
  const final = role.toObject();
  const finalChanges = diffObjects(before, final);
  await recordAudit({
    entity: 'Role', entityId: String(role._id), action: 'update', req, target: role.name,
    changes: finalChanges,
    metadata: {
      permissionsAdded: data.permissions?.filter((permission) => !before.permissions.includes(permission)) ?? [],
      permissionsRemoved: before.permissions.filter((permission) => !data.permissions?.includes(permission)),
      sensitivePermissionsGranted: sensitive(data.permissions ?? []).filter((permission) => !before.permissions.includes(permission)),
    },
  });
  ok(res, await roleResponse(role, req), 'Role updated');
}));

rolesRouter.post('/:id/duplicate', authorize('roles.write'), asyncHandler(async (req, res) => {
  const source = await RoleModel.findOne({ _id: req.params.id, deletedAt: null });
  if (!source) throw ApiError.notFound('Role not found');
  assertCanManageRole(req.user, source);
  assertCanGrantPermissions(req.user, source.permissions);
  const baseName = `${source.name} Copy`;
  let name = baseName;
  let suffix = 2;
  while (await RoleModel.exists(roleFilter(req, { name, deletedAt: null }))) name = `${baseName} ${suffix++}`;

  const role = await RoleModel.create({
    roleId: `role-${roleSlug(name)}-${crypto.randomBytes(3).toString('hex')}`,
    name,
    description: source.description,
    responsibilities: source.responsibilities,
    category: 'Custom',
    permissions: source.permissions,
    dataScopes: source.dataScopes,
    isSystem: false,
    protected: false,
    isActive: true,
    workspaceId: req.user?.workspaceId,
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Role', entityId: String(role._id), action: 'create', req, target: name, metadata: { duplicatedFrom: source.name } });
  created(res, await roleResponse(role, req), 'Role duplicated');
}));

rolesRouter.post('/:id/assign', authorize('roles.write'), validate(assignSchema), asyncHandler(async (req, res) => {
  const role = await RoleModel.findOne(roleFilter(req, { _id: req.params.id, deletedAt: null }));
  if (!role) throw ApiError.notFound('Role not found');
  const member = await AdminUser.findOne(roleFilter(req, { _id: (req.body as z.infer<typeof assignSchema>).userId, deletedAt: null }));
  if (!member) throw ApiError.notFound('Team member not found');
  if (String(member._id) === req.user!.id) throw ApiError.forbidden('You cannot change your own role');

  const previousRole = member.role;
  if (previousRole === 'Owner' && role.name !== 'Owner') {
    const activeOwners = await AdminUser.countDocuments(roleFilter(req, { role: 'Owner', isActive: true, deletedAt: null }));
    if (activeOwners <= 1) throw ApiError.conflict('The workspace must keep at least one active Owner');
  }
  assertCanAssignRole(req.user, role);
  const before = member.toObject();
  member.role = role.name;
  member.permissions = role.permissions;
  member.dataScopes = role.dataScopes;
  if (role.name === 'Owner') member.isActive = true;
  await member.save();

  await recordAudit({
    entity: 'AdminUser', entityId: String(member._id), action: 'assign', req, target: role.name,
    changes: diffObjects(before, member.toObject()),
    metadata: { previousRole, nextRole: role.name, isPrivilegedRole: role.protected },
  });
  ok(res, { id: String(member._id), role: member.role, permissions: member.permissions }, 'Role assigned');
}));

rolesRouter.delete('/:id', authorize('roles.write'), asyncHandler(async (req, res) => {
  const role = await RoleModel.findOne(roleFilter(req, { _id: req.params.id, deletedAt: null }));
  if (!role) throw ApiError.notFound('Role not found');
  assertCanManageRole(req.user, role);
  if (role.isSystem || role.protected) throw ApiError.forbidden('Built-in roles cannot be deleted');
  const count = await assignedCount(role.name, req);
  if (count > 0) throw ApiError.conflict('Reassign users before deleting this role');
  role.isActive = false;
  role.deletedAt = new Date();
  await role.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'Role', entityId: String(role._id), action: 'delete', req, target: role.name });
  ok(res, { deleted: true }, 'Role deleted');
}));
