import { Request } from 'express';
import {
  DEFAULT_WORKSPACE_ID,
  FULL_ACCESS_ROLES,
  SENSITIVE_PERMISSIONS,
  effectiveDataScope,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  isFullAccessRole,
  type DataScope,
} from '@teamrefine/shared';
import type { AuthUser } from '../types/express';
import { ApiError } from '../utils/apiError';

type Actor = Pick<AuthUser, 'id' | 'role' | 'permissions' | 'authType' | 'workspaceId' | 'teamIds' | 'dataScopes'> | null | undefined;

export interface ScopeOptions {
  ownerField?: string;
  assignedFields?: string[];
  teamField?: string;
  sharedField?: string;
}

export function isFullAccessUser(actor: Actor): boolean {
  if (!actor) return false;
  if (actor.authType === 'api_key') return Boolean(actor.permissions.includes('*'));
  return isFullAccessRole(actor.role) || actor.permissions.includes('*');
}

export function userHasPermission(actor: Actor, permission: string): boolean {
  if (!actor) return false;
  if (actor.authType === 'api_key') return hasPermission(undefined, actor.permissions, permission);
  return hasPermission(actor.role, actor.permissions, permission);
}

export function userHasAnyPermission(actor: Actor, ...permissions: string[]): boolean {
  if (!actor) return false;
  if (actor.authType === 'api_key') return hasAnyPermission(undefined, actor.permissions, ...permissions);
  return hasAnyPermission(actor.role, actor.permissions, ...permissions);
}

export function userHasAllPermissions(actor: Actor, ...permissions: string[]): boolean {
  if (!actor) return false;
  if (actor.authType === 'api_key') return hasAllPermissions(undefined, actor.permissions, ...permissions);
  return hasAllPermissions(actor.role, actor.permissions, ...permissions);
}

export function workspaceFilter(actor: Actor): Record<string, unknown> {
  return { workspaceId: actor?.workspaceId || DEFAULT_WORKSPACE_ID };
}

export function scopesFor(actor: Actor, module: string): DataScope[] {
  if (isFullAccessUser(actor)) return ['workspace'];
  const scopes = actor?.dataScopes ?? {};
  const fallback = effectiveDataScope(actor?.role, scopes, module);
  const values = new Set<DataScope>([fallback]);
  if (scopes[module]) values.add(scopes[module] as DataScope);
  if (scopes.default) values.add(scopes.default as DataScope);
  return Array.from(values);
}

export function dataScopeFilter(actor: Actor, module: string, options: ScopeOptions = {}): Record<string, unknown> {
  const scopes = scopesFor(actor, module);
  if (scopes.includes('workspace')) return workspaceFilter(actor);

  const ownerField = options.ownerField ?? 'createdBy';
  const assignedFields = options.assignedFields ?? ['assignedTo'];
  const teamField = options.teamField ?? 'teamId';
  const sharedField = options.sharedField ?? 'sharedWith';
  const actorId = actor?.id;
  const teamIds = actor?.teamIds ?? [];
  const clauses: Record<string, unknown>[] = [];

  if (scopes.includes('own') && actorId) clauses.push({ [ownerField]: actorId });
  if (scopes.includes('assigned') && actorId) {
    clauses.push({ $or: assignedFields.map((field) => ({ [field]: actorId })) });
    clauses.push({ [ownerField]: actorId });
  }
  if (scopes.includes('team')) {
    clauses.push({ [teamField]: { $in: teamIds } });
    if (actorId) clauses.push({ [ownerField]: actorId });
  }
  if (scopes.includes('shared') && actorId) clauses.push({ [sharedField]: actorId });

  const scopeClause = clauses.length ? { $or: clauses } : { [ownerField]: '__unassigned__' };
  return { $and: [workspaceFilter(actor), scopeClause] };
}

export function scopeQuery<T>(query: T, req: Request, module: string, options?: ScopeOptions): T {
  const filter = dataScopeFilter(req.user, module, options);
  return (query as unknown as { where: (value: Record<string, unknown>) => T }).where(filter);
}

function actorCanGrant(actor: Actor, permissions: readonly string[]): boolean {
  return permissions.every((permission) => userHasPermission(actor, permission));
}

export function assertCanGrantPermissions(actor: Actor, permissions: readonly string[]): void {
  if (isFullAccessUser(actor)) return;
  if (permissions.includes('*')) throw ApiError.forbidden('You cannot grant unrestricted access');
  if (permissions.some((permission) => (FULL_ACCESS_ROLES as readonly string[]).includes(permission))) {
    throw ApiError.forbidden('You cannot grant a full-access role');
  }
  if (permissions.some((permission) => SENSITIVE_PERMISSIONS.has(permission)) && !userHasAllPermissions(actor, ...permissions.filter((permission) => SENSITIVE_PERMISSIONS.has(permission)))) {
    throw ApiError.forbidden('You cannot grant sensitive permissions you do not hold');
  }
  if (!actorCanGrant(actor, permissions)) throw ApiError.forbidden('You cannot grant permissions you do not hold');
}

interface RoleLike {
  name: string;
  isSystem: boolean;
  protected: boolean;
  permissions: string[];
}

export function assertCanAssignRole(actor: Actor, role: RoleLike): void {
  if (role.name === 'Owner' && actor?.role !== 'Owner') {
    throw ApiError.forbidden('Only the workspace Owner can assign another Owner');
  }
  if (role.protected && !isFullAccessUser(actor)) {
    throw ApiError.forbidden('Only full-access administrators can assign protected roles');
  }
  if (!isFullAccessUser(actor) && !userHasPermission(actor, 'roles.assign')) {
    throw ApiError.forbidden('Missing permission: roles.assign');
  }
  assertCanGrantPermissions(actor, role.permissions);
}

export function assertCanManageRole(actor: Actor, role: RoleLike): void {
  if (role.protected && actor?.role !== 'Owner') {
    throw ApiError.forbidden('Only the workspace Owner can change protected role configuration');
  }
  if (role.isSystem && !isFullAccessUser(actor)) {
    throw ApiError.forbidden('Only full-access administrators can change system roles');
  }
  if (!isFullAccessUser(actor) && !userHasPermission(actor, 'roles.write')) {
    throw ApiError.forbidden('Missing permission: roles.write');
  }
}

export function requireActor(actor: Actor): AuthUser {
  if (!actor || !('id' in actor)) throw ApiError.unauthorized();
  return actor as AuthUser;
}
