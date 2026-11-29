import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_WORKSPACE_ID,
  FULL_ACCESS_ROLES,
  PERMISSION_MODULES,
  PROTECTED_ROLES,
  ROLE_DEFINITIONS,
  SENSITIVE_PERMISSIONS,
  effectiveDataScope,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  isFullAccessRole,
  isProtectedRole,
} from '@teamrefine/shared';
import {
  assertCanAssignRole,
  assertCanGrantPermissions,
  assertCanManageRole,
  dataScopeFilter,
  isFullAccessUser,
  requireActor,
  scopesFor,
  userHasAllPermissions,
  userHasAnyPermission,
  userHasPermission,
  workspaceFilter,
} from '../src/services/rbac';
import type { AuthUser } from '../src/types/express';
import { ApiError } from '../src/utils/apiError';

function actor(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-1',
    email: 'user@example.com',
    name: 'Test User',
    role: 'Team Member',
    permissions: [],
    ...overrides,
  };
}

function expectForbidden(action: () => void): void {
  assert.throws(action, (error) => error instanceof ApiError && error.statusCode === 403);
}

test('full-access roles pass every current and future permission', () => {
  for (const role of FULL_ACCESS_ROLES) {
    assert.equal(isFullAccessRole(role), true);
    assert.equal(hasPermission(role, [], 'future.module.action'), true);
    assert.equal(userHasPermission(actor({ role }), 'future.module.action'), true);
    assert.equal(userHasAnyPermission(actor({ role }), 'future.module.action'), true);
    assert.equal(userHasAllPermissions(actor({ role }), 'future.module.action', 'another.future.action'), true);
  }
});

test('regular roles are enforced with legacy aliases and without sensitive escalation', () => {
  const viewer = actor({ role: 'Viewer', permissions: ['reports.read', 'projects.read'] });
  assert.equal(userHasPermission(viewer, 'reports.view'), true);
  assert.equal(userHasPermission(viewer, 'reports.export'), true);
  assert.equal(userHasPermission(viewer, 'projects.create'), false);
  assert.equal(userHasPermission(viewer, 'projects.delete'), false);

  const sales = actor({ role: 'Sales Executive', permissions: ['leads.write'] });
  assert.equal(userHasPermission(sales, 'leads.create'), true);
  assert.equal(userHasPermission(sales, 'leads.edit'), true);
  assert.equal(userHasPermission(sales, 'leads.assign'), true);
  assert.equal(userHasPermission(sales, 'payments.approve'), false);
  assert.equal(hasPermission(null, ['payments.write'], 'payments.approve'), false);
  assert.equal(hasAnyPermission(null, ['leads.read'], 'leads.view', 'projects.read'), true);
  assert.equal(hasAllPermissions(null, ['leads.read', 'clients.read'], 'leads.view', 'clients.view'), true);
});

test('API keys do not inherit role overrides', () => {
  const apiKey = actor({ role: 'Admin', authType: 'api_key', permissions: ['leads.read'] });
  assert.equal(isFullAccessUser(apiKey), false);
  assert.equal(userHasPermission(apiKey, 'leads.read'), true);
  assert.equal(userHasPermission(apiKey, 'settings.write'), false);

  const wildcardKey = actor({ role: 'Team Member', authType: 'api_key', permissions: ['*'] });
  assert.equal(isFullAccessUser(wildcardKey), true);
  assert.equal(userHasPermission(wildcardKey, 'future.module.action'), true);
});

test('workspace filter is strictly scoped to the active workspace', () => {
  assert.deepEqual(workspaceFilter(actor({ workspaceId: 'workspace-2' })), {
    workspaceId: 'workspace-2',
  });
  assert.deepEqual(workspaceFilter(actor()), {
    workspaceId: DEFAULT_WORKSPACE_ID,
  });
});

test('full-access users get workspace data scope with no record restrictions', () => {
  for (const role of FULL_ACCESS_ROLES) {
    const user = actor({ role, permissions: [], dataScopes: { leads: 'own' } });
    assert.deepEqual(scopesFor(user, 'leads'), ['workspace']);
    assert.deepEqual(dataScopeFilter(user, 'leads'), workspaceFilter(user));
  }
});

test('data scope filters combine workspace isolation with own, assigned, team, and shared clauses', () => {
  const own = actor({ dataScopes: { default: 'own' } });
  assert.deepEqual(dataScopeFilter(own, 'leads'), {
    $and: [
      workspaceFilter(own),
      { $or: [{ createdBy: 'user-1' }] },
    ],
  });

  const assigned = actor({ dataScopes: { default: 'assigned' } });
  assert.deepEqual(dataScopeFilter(assigned, 'tasks'), {
    $and: [
      workspaceFilter(assigned),
      { $or: [{ $or: [{ assignedTo: 'user-1' }] }, { createdBy: 'user-1' }] },
    ],
  });

  const team = actor({ dataScopes: { default: 'team' }, teamIds: ['team-a'] });
  assert.deepEqual(dataScopeFilter(team, 'projects'), {
    $and: [
      workspaceFilter(team),
      { $or: [{ teamId: { $in: ['team-a'] } }, { createdBy: 'user-1' }] },
    ],
  });

  const shared = actor({ dataScopes: { default: 'shared' } });
  assert.deepEqual(dataScopeFilter(shared, 'documents'), {
    $and: [
      workspaceFilter(shared),
      { $or: [{ sharedWith: 'user-1' }] },
    ],
  });
});

test('permission grants cannot escalate wildcard, role strings, or unheld sensitive permissions', () => {
  expectForbidden(() => assertCanGrantPermissions(actor({ permissions: ['roles.write'] }), ['*']));
  expectForbidden(() => assertCanGrantPermissions(actor({ permissions: ['roles.write'] }), ['Admin']));
  expectForbidden(() => assertCanGrantPermissions(actor({ permissions: ['leads.write'] }), ['clients.read']));
  expectForbidden(() => assertCanGrantPermissions(actor({ permissions: ['roles.write'] }), ['payments.approve']));
  assert.doesNotThrow(() => assertCanGrantPermissions(actor({ role: 'Admin' }), ['payments.approve', 'security.configure']));
});

test('sensitive permissions are explicitly marked', () => {
  for (const permission of ['security.configure', 'roles.assign', 'workspaces.transfer', 'payments.approve']) {
    assert.equal(SENSITIVE_PERMISSIONS.has(permission), true);
  }
});

test('role assignment and management enforce protected roles and owner protection', () => {
  const admin = actor({ role: 'Admin' });
  const manager = actor({ role: 'Manager', permissions: ['roles.assign', 'roles.write', 'leads.read'] });
  const ownerRole = { name: 'Owner', isSystem: true, protected: true, permissions: [] };
  const adminRole = { name: 'Admin', isSystem: true, protected: true, permissions: [] };
  const customRole = { name: 'Custom', isSystem: false, protected: false, permissions: ['leads.read'] };

  expectForbidden(() => assertCanAssignRole(manager, ownerRole));
  expectForbidden(() => assertCanAssignRole(manager, adminRole));
  expectForbidden(() => assertCanManageRole(manager, ownerRole));
  expectForbidden(() => assertCanManageRole(manager, adminRole));
  assert.doesNotThrow(() => assertCanAssignRole(admin, adminRole));
  assert.doesNotThrow(() => assertCanAssignRole(manager, customRole));
  assert.doesNotThrow(() => assertCanManageRole(manager, customRole));
});

test('protected role detection covers Owner, Admin, and Super Admin', () => {
  assert.deepEqual([...PROTECTED_ROLES], ['Owner', 'Admin', 'Super Admin']);
  assert.equal(isProtectedRole('Owner'), true);
  assert.equal(isProtectedRole('Manager'), false);
});

test('default role definitions cover every required role and keep privileged roles empty', () => {
  const names = ROLE_DEFINITIONS.map((definition) => definition.name);
  for (const name of [
    'Owner', 'Admin', 'Manager', 'Team Lead', 'Sales Executive', 'Project Manager',
    'Developer', 'Designer', 'QA Engineer', 'Finance', 'HR', 'Client', 'Viewer',
  ]) {
    assert.equal(names.includes(name), true, `missing role definition: ${name}`);
  }
  const admin = ROLE_DEFINITIONS.find((definition) => definition.name === 'Admin');
  assert.deepEqual(admin?.permissions, []);
  assert.equal(admin?.protected, true);

  const viewer = ROLE_DEFINITIONS.find((definition) => definition.name === 'Viewer');
  assert.equal(viewer?.permissions.every((permission) => !permission.endsWith('.write') && !permission.endsWith('.delete')), true);

  const finance = ROLE_DEFINITIONS.find((definition) => definition.name === 'Finance');
  assert.equal(finance?.permissions.includes('payments.approve'), true);
  assert.equal(finance?.permissions.includes('security.configure'), false);
});

test('permission catalogue includes the required modules and granular actions', () => {
  const keys = PERMISSION_MODULES.map((module) => module.key);
  for (const key of ['dashboard', 'reports', 'leads', 'projects', 'tasks', 'payments', 'documents', 'team', 'roles', 'security', 'workspaces']) {
    assert.equal(keys.includes(key), true, `missing permission module: ${key}`);
  }
  const leads = PERMISSION_MODULES.find((module) => module.key === 'leads');
  for (const action of ['view', 'create', 'edit', 'delete', 'assign', 'unassign', 'export', 'import']) {
    assert.equal(leads?.actions.includes(action), true, `missing leads action: ${action}`);
  }
});

test('effective data scope honors role overrides and configured scopes', () => {
  assert.equal(effectiveDataScope('Admin', { default: 'own' }, 'leads'), 'workspace');
  assert.equal(effectiveDataScope('Manager', { default: 'own', leads: 'team' }, 'leads'), 'team');
  assert.equal(effectiveDataScope('Manager', undefined, 'leads'), 'own');
});

test('requireActor rejects unauthenticated actors', () => {
  assert.throws(() => requireActor(null), (error) => error instanceof ApiError && error.statusCode === 401);
  assert.equal(requireActor(actor()).id, 'user-1');
});
