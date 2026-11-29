import { Router, type Request } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  DATA_SCOPES,
  FULL_ACCESS_ROLES,
  PERMISSIONS,
  PROTECTED_ROLES,
  ROLE_DEFINITIONS,
  SENSITIVE_PERMISSIONS,
} from '@teamrefine/shared';
import { env } from '../config/env';
import { AdminUser } from '../models/AdminUser';
import { Role as RoleModel } from '../models/Role';
import { protect, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex } from '../utils/query';
import { diffObjects, recordAudit } from '../services/audit';
import {
  assertCanAssignRole,
  assertCanGrantPermissions,
  dataScopeFilter,
  isFullAccessUser,
  workspaceFilter,
} from '../services/rbac';

export const teamRouter = Router();
teamRouter.use(protect);

const permissionSchema = z.enum(PERMISSIONS);
const dataScopeSchema = z.record(z.string(), z.enum(DATA_SCOPES));

const memberSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(8).optional(),
  role: z.string().trim().min(1).max(60).default('Team Member'),
  permissions: z.array(permissionSchema).optional(),
  dataScopes: dataScopeSchema.optional(),
  title: z.string().optional(),
  phone: z.string().optional(),
  isActive: z.boolean().default(true),
});

const createMemberSchema = memberSchema.extend({
  password: z.string().min(8),
});

interface RoleLike {
  name: string;
  permissions: string[];
  dataScopes: Record<string, string>;
  isSystem: boolean;
  protected: boolean;
}

const isFullAccessRole = (name: string) => (FULL_ACCESS_ROLES as readonly string[]).includes(name);
const isProtectedRoleName = (name: string) => (PROTECTED_ROLES as readonly string[]).includes(name);
const sensitive = (permissions: readonly string[]) => permissions.filter((permission) => SENSITIVE_PERMISSIONS.has(permission));

async function findRole(name: string, activeOnly: boolean, req: Request): Promise<RoleLike | undefined> {
  const definition = ROLE_DEFINITIONS.find((item) => item.name === name);
  if (definition) {
    return {
      name: definition.name,
      permissions: isFullAccessRole(definition.name) ? [] : [...definition.permissions],
      dataScopes: { ...definition.dataScopes },
      isSystem: definition.isSystem,
      protected: definition.protected,
    };
  }
  const roleDoc = await RoleModel.findOne({
    name,
    deletedAt: null,
    ...workspaceFilter(req.user),
    ...(activeOnly ? { isActive: true } : {}),
  });
  if (!roleDoc) return undefined;
  return {
    name: roleDoc.name,
    permissions: [...roleDoc.permissions],
    dataScopes: { ...roleDoc.dataScopes },
    isSystem: roleDoc.isSystem,
    protected: roleDoc.protected,
  };
}

async function requireRole(name: string, req: Request): Promise<RoleLike> {
  const role = await findRole(name, true, req);
  if (!role) throw ApiError.badRequest('Role is not recognized');
  return role;
}

async function roleForMember(member: { role: string; permissions: string[]; dataScopes: Record<string, string> }, req: Request): Promise<RoleLike> {
  return await findRole(member.role, false, req) ?? {
    name: member.role,
    permissions: [...member.permissions],
    dataScopes: { ...member.dataScopes },
    isSystem: false,
    protected: isProtectedRoleName(member.role),
  };
}

async function assertNoFinalActiveOwner(
  member: { _id: unknown; role: string; isActive: boolean },
  nextRole: string,
  nextIsActive: boolean,
  req: Request,
): Promise<void> {
  if (member.role !== 'Owner' || !member.isActive) return;
  if (nextRole === 'Owner' && nextIsActive) return;
  const otherOwners = await AdminUser.countDocuments({
    role: 'Owner',
    isActive: true,
    deletedAt: null,
    _id: { $ne: member._id },
    ...workspaceFilter(req.user),
  });
  if (otherOwners === 0) throw ApiError.conflict('The workspace must keep at least one active Owner');
}

teamRouter.get('/', authorize('team.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { deletedAt: null };
  const regex = searchRegex(req.query.search as string | undefined);
  if (regex) filter.$or = [{ name: regex }, { email: regex }, { title: regex }, { role: regex }];
  const scope = dataScopeFilter(req.user, 'team', {
    ownerField: 'createdBy',
    assignedFields: ['assignedTo'],
    teamField: 'teamIds',
  });
  const scopedFilter = {
    ...filter,
    $and: [
      ...((filter.$and as Record<string, unknown>[] | undefined) ?? []),
      ...((scope.$and as Record<string, unknown>[] | undefined) ?? []),
      ...(scope.$or ? [{ $or: scope.$or }] : []),
    ],
  };
  const [members, total] = await Promise.all([
    AdminUser.find(scopedFilter)
      .select('-passwordHash -passwordResetTokenHash -passwordResetExpires -tokenHash')
      .sort(getSort(req.query, 'createdAt'))
      .skip(skip)
      .limit(limit)
      .lean(),
    AdminUser.countDocuments(scopedFilter),
  ]);
  ok(res, paginate(members, total, page, limit));
}));

teamRouter.get('/permissions', authorize('team.read'), asyncHandler(async (_req, res) => {
  ok(res, PERMISSIONS);
}));

teamRouter.get('/data-scopes', authorize('team.read'), asyncHandler(async (_req, res) => {
  ok(res, DATA_SCOPES);
}));

teamRouter.post('/', authorize('team.write'), validate(createMemberSchema), asyncHandler(async (req, res) => {
  const data = req.body as z.infer<typeof createMemberSchema>;
  const role = await requireRole(data.role, req);
  assertCanAssignRole(req.user, role);
  const grantedPermissions = data.permissions === undefined ? role.permissions : data.permissions;
  assertCanGrantPermissions(req.user, grantedPermissions);
  const permissions = isFullAccessRole(role.name) ? [] : grantedPermissions;
  const dataScopes = data.dataScopes === undefined ? role.dataScopes : data.dataScopes;
  if (await AdminUser.exists({ email: data.email.toLowerCase() })) throw ApiError.conflict('A user with this email already exists');
  const member = await AdminUser.create({
    name: data.name,
    email: data.email.toLowerCase(),
    passwordHash: await bcrypt.hash(data.password, env.BCRYPT_ROUNDS),
    role: role.name,
    permissions,
    dataScopes,
    title: data.title,
    phone: data.phone,
    isActive: data.isActive,
    workspaceId: req.user?.workspaceId,
    createdBy: req.user?.id,
  });
  await recordAudit({
    entity: 'AdminUser',
    entityId: String(member._id),
    action: 'create',
    req,
    target: member.email,
    workspaceId: member.workspaceId,
    changes: diffObjects({}, member.toObject()),
    metadata: {
      previousRole: null,
      nextRole: role.name,
      permissionAdded: permissions,
      permissionRemoved: [],
      sensitivePermissionsGranted: sensitive(permissions),
      isPrivilegedRole: role.protected || isFullAccessRole(role.name),
    },
  });
  created(res, { id: String(member._id), name: member.name, email: member.email, role: member.role, permissions: member.permissions, isActive: member.isActive }, 'Team member created');
}));

teamRouter.put('/:id', authorize('team.write'), validate(memberSchema.partial()), asyncHandler(async (req, res) => {
  const member = await AdminUser.findOne({ _id: req.params.id, deletedAt: null, ...workspaceFilter(req.user) });
  if (!member) throw ApiError.notFound('Team member not found');
  const data = req.body as Partial<z.infer<typeof memberSchema>>;
  const isSelf = req.user?.id === String(member._id);
  if (data.role !== undefined && data.role !== member.role && isSelf) {
    throw ApiError.forbidden('You cannot change your own role');
  }
  const currentRole = await roleForMember(member, req);
  const nextRole = data.role === undefined ? currentRole : await requireRole(data.role, req);
  if (currentRole.protected && !isFullAccessUser(req.user)) {
    throw ApiError.forbidden('Only full-access administrators can manage protected roles');
  }
  if (data.role !== undefined) assertCanAssignRole(req.user, nextRole);
  if (data.email && data.email.toLowerCase() !== member.email) {
    if (await AdminUser.exists({ email: data.email.toLowerCase(), _id: { $ne: member._id } })) {
      throw ApiError.conflict('A user with this email already exists');
    }
  }
  const previousRole = member.role;
  const previousPermissions = [...member.permissions];
  const roleChanged = nextRole.name !== previousRole;
  const grantedPermissions = data.permissions !== undefined
    ? data.permissions
    : roleChanged
      ? nextRole.permissions
      : [...member.permissions];
  if (data.permissions !== undefined || roleChanged) assertCanGrantPermissions(req.user, grantedPermissions);
  const permissions = isFullAccessRole(nextRole.name) ? [] : grantedPermissions;
  const dataScopes = data.dataScopes !== undefined
    ? data.dataScopes
    : roleChanged
      ? nextRole.dataScopes
      : member.dataScopes;
  const nextIsActive = data.isActive ?? member.isActive;
  await assertNoFinalActiveOwner(member, nextRole.name, nextIsActive, req);
  if (isSelf && nextIsActive === false) throw ApiError.badRequest('You cannot deactivate your own account');
  const before = member.toObject();
  if (data.password) member.passwordHash = await bcrypt.hash(data.password, env.BCRYPT_ROUNDS);
  if (data.name !== undefined) member.name = data.name;
  if (data.email !== undefined) member.email = data.email.toLowerCase();
  if (data.title !== undefined) member.title = data.title;
  if (data.phone !== undefined) member.phone = data.phone;
  member.role = nextRole.name;
  member.permissions = permissions;
  member.dataScopes = dataScopes;
  member.isActive = nextIsActive;
  await member.save();
  const final = member.toObject();
  await recordAudit({
    entity: 'AdminUser',
    entityId: String(member._id),
    action: 'update',
    req,
    target: member.email,
    workspaceId: member.workspaceId,
    changes: diffObjects(before, final),
    metadata: {
      previousRole,
      nextRole: member.role,
      permissionAdded: permissions.filter((permission) => !previousPermissions.includes(permission)),
      permissionRemoved: previousPermissions.filter((permission) => !permissions.includes(permission)),
      sensitivePermissionsGranted: permissions.filter((permission) => SENSITIVE_PERMISSIONS.has(permission) && !previousPermissions.includes(permission)),
      isPrivilegedRole: nextRole.protected || isFullAccessRole(member.role),
    },
  });
  ok(res, { id: String(member._id), name: member.name, email: member.email, role: member.role, permissions: member.permissions, isActive: member.isActive }, 'Team member updated');
}));

teamRouter.delete('/:id', authorize('team.write'), asyncHandler(async (req, res) => {
  const member = await AdminUser.findOne({ _id: req.params.id, deletedAt: null, ...workspaceFilter(req.user) });
  if (!member) throw ApiError.notFound('Team member not found');
  if (req.user?.id === String(member._id)) throw ApiError.badRequest('You cannot deactivate your own account');
  const currentRole = await roleForMember(member, req);
  if (currentRole.protected && !isFullAccessUser(req.user)) {
    throw ApiError.forbidden('Only full-access administrators can manage protected roles');
  }
  await assertNoFinalActiveOwner(member, member.role, false, req);
  const before = member.toObject();
  member.isActive = false;
  member.deletedAt = new Date();
  await member.save({ validateBeforeSave: false });
  await recordAudit({
    entity: 'AdminUser',
    entityId: String(member._id),
    action: 'delete',
    req,
    target: member.email,
    workspaceId: member.workspaceId,
    changes: diffObjects(before, member.toObject()),
    metadata: {
      previousRole: member.role,
      nextRole: null,
      isPrivilegedRole: currentRole.protected || isFullAccessRole(member.role),
    },
  });
  ok(res, { deactivated: true }, 'Team member deactivated');
}));
