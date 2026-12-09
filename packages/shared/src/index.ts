export const LEAD_SOURCES = [
  'LinkedIn', 'Facebook', 'Instagram', 'Website', 'WhatsApp',
  'Referral', 'Email', 'Cold outreach', 'Enquiry Link', 'Other',
] as const;

export const ENQUIRY_TYPES = [
  'Website Development', 'Mobile App Development', 'Web Application',
  'E-commerce Website', 'UI/UX Design', 'Website Redesign',
  'Custom Software', 'Maintenance', 'Other',
] as const;
export const OTP_CHANNELS = ['email', 'phone'] as const;

export const LEAD_STATUSES = [
  'New', 'Contacted', 'Responded', 'Meeting Scheduled', 'Requirement Received',
  'Proposal Sent', 'Negotiation', 'Won', 'Lost', 'Follow-up',
] as const;

export const LEAD_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

export const CLIENT_STATUSES = ['Active', 'Inactive', 'Prospect', 'Completed', 'Archived'] as const;

export const PROJECT_TYPES = [
  'Website Development', 'Mobile App Development', 'Android App', 'iOS App',
  'Web Application', 'E-commerce Website', 'UI/UX Design', 'Website Redesign',
  'Custom Software', 'Maintenance', 'Other',
] as const;

export const PROJECT_STATUSES = [
  'Inquiry', 'Planning', 'Requirements', 'Design', 'Development', 'Testing',
  'Client Review', 'Revision', 'Deployment', 'Completed', 'On Hold', 'Cancelled',
] as const;

export const PROJECT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

export const TASK_STATUSES = ['To Do', 'In Progress', 'Review', 'Completed', 'Blocked'] as const;
export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

export const MILESTONE_STATUSES = [
  'Pending', 'In Progress', 'Completed', 'Approved', 'On Hold',
] as const;

export const QUOTATION_STATUSES = [
  'Draft', 'Sent', 'Viewed', 'Accepted', 'Rejected', 'Expired',
] as const;

export const PAYMENT_STATUSES = ['Pending', 'Partially Paid', 'Paid', 'Overdue'] as const;
export const PAYMENT_METHODS = [
  'Bank Transfer', 'UPI', 'Credit Card', 'Debit Card', 'Cash', 'Cheque', 'Other',
] as const;

export const FOLLOWUP_TYPES = [
  'Phone call', 'WhatsApp', 'Email', 'LinkedIn message', 'Meeting', 'Other',
] as const;
export const FOLLOWUP_STATUSES = ['Pending', 'Completed', 'Rescheduled', 'Cancelled'] as const;

export const NOTIFICATION_CATEGORIES = [
  'Leads', 'Follow-ups', 'Projects', 'Tasks', 'Milestones', 'Finance',
  'Documents', 'Team', 'Reports', 'Automation', 'Integrations', 'Security', 'System',
] as const;

export const NOTIFICATION_PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'] as const;
export const NOTIFICATION_LEVELS = ['all', 'important', 'off'] as const;
export const NOTIFICATION_FREQUENCIES = ['instant', 'daily', 'weekly', 'off'] as const;

export const DEFAULT_NOTIFICATION_PREFERENCES: Record<string, {
  inApp: 'all' | 'important' | 'off';
  email: 'all' | 'important' | 'off';
  frequency: 'instant' | 'daily' | 'weekly' | 'off';
}> = Object.fromEntries(
  NOTIFICATION_CATEGORIES.map((category) => [
    category,
    { inApp: 'all' as const, email: category === 'Security' ? 'all' as const : 'important' as const, frequency: 'instant' as const },
  ]),
);

export const ACTIVITY_TYPES = [
  'Call', 'Email', 'WhatsApp', 'LinkedIn', 'Meeting', 'Note', 'System',
] as const;

export const VISIBILITY = ['Internal', 'Client Visible'] as const;

export const INVOICE_STATUSES = ['Draft', 'Sent', 'Paid', 'Overdue', 'Cancelled'] as const;
export const EXPENSE_STATUSES = ['Pending', 'Approved', 'Rejected', 'Reimbursed'] as const;
export const EXPENSE_CATEGORIES = ['Software', 'Infrastructure', 'Marketing', 'Travel', 'Tools', 'Services', 'Other'] as const;
export const CHANGE_REQUEST_STATUSES = ['Pending', 'Approved', 'Rejected', 'Completed'] as const;
export const TIME_LOG_STATUSES = ['Draft', 'Submitted', 'Approved', 'Rejected'] as const;
export const AUTOMATION_TRIGGERS = ['lead.created', 'lead.status.changed', 'lead.score.updated', 'project.status.changed', 'task.overdue', 'payment.overdue', 'invoice.overdue'] as const;
export const AUTOMATION_ACTIONS = ['createTask', 'createFollowUp', 'assignLead', 'notifyAdmins', 'notifyClient', 'setPriority', 'addTag'] as const;
export const WORKSPACE_PLANS = ['Free', 'Starter', 'Growth', 'Scale'] as const;
export const INTEGRATION_PROVIDERS = ['gmail', 'outlook', 'whatsapp', 'calendar', 'googleSheets', 'eSignature', 'accounting'] as const;

export const DEFAULT_WORKSPACE_ID = 'main';

export const ROLES = [
  'Owner', 'Admin', 'Super Admin', 'Manager', 'Team Lead', 'Sales Executive',
  'Project Manager', 'Developer', 'Designer', 'QA Engineer', 'Finance', 'HR',
  'Client', 'Viewer', 'Team Member', 'Workspace Admin', 'Workspace Member',
] as const;

export const FULL_ACCESS_ROLES = ['Owner', 'Admin', 'Super Admin'] as const;
export const PROTECTED_ROLES = ['Owner', 'Admin', 'Super Admin'] as const;
export const DATA_SCOPES = ['workspace', 'team', 'assigned', 'own', 'shared'] as const;
export type DataScope = (typeof DATA_SCOPES)[number];
export const ROLE_CATEGORIES = ['Administration', 'Sales', 'Delivery', 'Finance', 'Operations', 'External', 'Read-only', 'Legacy', 'Custom'] as const;

export const PERMISSION_ACTIONS = [
  'view', 'create', 'edit', 'delete', 'assign', 'unassign', 'approve', 'reject',
  'complete', 'archive', 'restore', 'export', 'import', 'download', 'upload',
  'manage', 'configure',
] as const;

export const ACTION_LABELS: Record<string, string> = {
  view: 'View', read: 'View', create: 'Create', edit: 'Edit', delete: 'Delete',
  assign: 'Assign', unassign: 'Unassign', approve: 'Approve', reject: 'Reject',
  complete: 'Complete', archive: 'Archive', restore: 'Restore', export: 'Export',
  import: 'Import', download: 'Download', upload: 'Upload', manage: 'Manage',
  configure: 'Configure', write: 'Create / Edit',
};

export const DATA_SCOPE_LABELS: Record<string, string> = {
  workspace: 'Workspace', team: 'Team', assigned: 'Assigned', own: 'Own', shared: 'Shared',
};

interface PermissionModule {
  key: string;
  label: string;
  group: string;
  actions: readonly string[];
}

export const PERMISSION_MODULES: readonly PermissionModule[] = [
  { key: 'dashboard', label: 'Dashboard', group: 'Overview', actions: ['view'] },
  { key: 'reports', label: 'Advanced Reports', group: 'Overview', actions: ['view', 'export'] },
  { key: 'leads', label: 'Leads', group: 'Sales', actions: ['view', 'create', 'edit', 'delete', 'assign', 'unassign', 'export', 'import'] },
  { key: 'enquiryLinks', label: 'Enquiry Links', group: 'Sales', actions: ['view', 'create', 'edit', 'delete', 'manage'] },
  { key: 'clients', label: 'Clients', group: 'Sales', actions: ['view', 'create', 'edit', 'delete', 'export'] },
  { key: 'followups', label: 'Follow-ups', group: 'Sales', actions: ['view', 'create', 'edit', 'delete', 'complete', 'assign'] },
  { key: 'projects', label: 'Projects', group: 'Delivery', actions: ['view', 'create', 'edit', 'delete', 'assign', 'archive', 'restore'] },
  { key: 'tasks', label: 'Tasks', group: 'Delivery', actions: ['view', 'create', 'edit', 'delete', 'assign', 'unassign', 'complete'] },
  { key: 'milestones', label: 'Milestones', group: 'Delivery', actions: ['view', 'create', 'edit', 'delete', 'complete'] },
  { key: 'timeLogs', label: 'Time Logs', group: 'Delivery', actions: ['view', 'create', 'edit', 'delete', 'approve', 'reject'] },
  { key: 'changeRequests', label: 'Change Requests', group: 'Delivery', actions: ['view', 'create', 'edit', 'delete', 'approve', 'reject', 'complete'] },
  { key: 'updates', label: 'Project Updates', group: 'Delivery', actions: ['view', 'create', 'edit', 'delete'] },
  { key: 'quotations', label: 'Quotations', group: 'Finance', actions: ['view', 'create', 'edit', 'delete', 'approve', 'export'] },
  { key: 'payments', label: 'Payments', group: 'Finance', actions: ['view', 'create', 'edit', 'delete', 'approve', 'export'] },
  { key: 'invoices', label: 'Invoices', group: 'Finance', actions: ['view', 'create', 'edit', 'delete', 'approve', 'download'] },
  { key: 'expenses', label: 'Expenses', group: 'Finance', actions: ['view', 'create', 'edit', 'delete', 'approve', 'export'] },
  { key: 'documents', label: 'Documents', group: 'Workspace', actions: ['view', 'create', 'edit', 'delete', 'upload', 'download', 'share'] },
  { key: 'activities', label: 'Activities', group: 'Workspace', actions: ['view', 'create', 'edit', 'export'] },
  { key: 'notifications', label: 'Notifications', group: 'Workspace', actions: ['view', 'create', 'edit', 'manage'] },
  { key: 'automation', label: 'Automation', group: 'Workspace', actions: ['view', 'create', 'edit', 'manage'] },
  { key: 'providers', label: 'Providers', group: 'Workspace', actions: ['view', 'create', 'edit', 'manage'] },
  { key: 'onboarding', label: 'Onboarding', group: 'Workspace', actions: ['view', 'create', 'edit', 'manage'] },
  { key: 'portal', label: 'Client Portal', group: 'Workspace', actions: ['view', 'create', 'edit', 'manage'] },
  { key: 'audit', label: 'Audit Log', group: 'System', actions: ['view', 'export'] },
  { key: 'settings', label: 'Settings', group: 'System', actions: ['view', 'edit', 'configure'] },
  { key: 'workspaceSettings', label: 'Workspace Settings', group: 'System', actions: ['view', 'edit', 'configure'] },
  { key: 'team', label: 'Team', group: 'System', actions: ['view', 'create', 'edit', 'delete', 'assign', 'manage'] },
  { key: 'roles', label: 'Roles & Permissions', group: 'System', actions: ['view', 'create', 'edit', 'delete', 'assign', 'manage'] },
  { key: 'security', label: 'Security', group: 'System', actions: ['view', 'edit', 'manage', 'configure'] },
  { key: 'integrations', label: 'Integrations', group: 'System', actions: ['view', 'create', 'edit', 'delete', 'manage'] },
  { key: 'billing', label: 'Billing', group: 'System', actions: ['view', 'edit', 'manage'] },
  { key: 'workspaces', label: 'Workspaces', group: 'System', actions: ['view', 'edit', 'configure', 'transfer'] },
  { key: 'permissions', label: 'Permission Management', group: 'System', actions: ['view', 'configure'] },
];

const LEGACY_PERMISSIONS = [
  'leads.read', 'leads.write', 'leads.delete',
  'clients.read', 'clients.write', 'clients.delete',
  'projects.read', 'projects.write', 'projects.delete',
  'tasks.read', 'tasks.write', 'tasks.delete',
  'milestones.read', 'milestones.write',
  'quotations.read', 'quotations.write', 'quotations.delete',
  'payments.read', 'payments.write', 'payments.delete',
  'followups.read', 'followups.write',
  'activities.read', 'activities.write',
  'updates.read', 'updates.write',
  'documents.read', 'documents.write', 'documents.delete',
  'notifications.read', 'notifications.write',
  'portal.read', 'portal.write',
  'reports.read', 'settings.read', 'settings.write',
  'team.read', 'team.write', 'integrations.read', 'integrations.write',
  'timeLogs.read', 'timeLogs.write', 'timeLogs.delete',
  'changeRequests.read', 'changeRequests.write',
  'invoices.read', 'invoices.write', 'invoices.delete',
  'expenses.read', 'expenses.write', 'expenses.delete',
  'automation.read', 'automation.write',
  'workspaces.read', 'workspaces.write',
  'billing.read', 'billing.write',
  'security.read', 'security.write',
] as const;

const GENERATED_PERMISSIONS = PERMISSION_MODULES.flatMap((module) => {
  const actions = module.actions.includes('view') ? ['read', 'view', ...module.actions.filter((action) => action !== 'view')] : [...module.actions];
  return actions.map((action) => `${module.key}.${action}`);
});

export const PERMISSIONS = Array.from(new Set<string>([...LEGACY_PERMISSIONS, ...GENERATED_PERMISSIONS])) as [string, ...string[]];

export const SENSITIVE_PERMISSIONS = new Set([
  'security.configure', 'roles.manage', 'roles.assign', 'roles.configure', 'permissions.configure',
  'workspaces.transfer', 'billing.manage', 'payments.approve', 'invoices.approve',
  'expenses.approve', 'quotations.approve', 'timeLogs.approve', 'changeRequests.approve',
  'team.delete', 'team.assign', 'settings.configure',
]);

export const PERMISSION_ALIASES: Record<string, string> = {
  'dashboard.view': 'dashboard.read',
  'reports.view': 'reports.read',
  'enquiryLinks.read': 'leads.read',
  'enquiryLinks.view': 'leads.read',
  'enquiryLinks.create': 'leads.write',
  'enquiryLinks.edit': 'leads.write',
  'enquiryLinks.delete': 'leads.delete',
  'onboarding.read': 'team.read',
  'onboarding.view': 'team.read',
  'audit.read': 'settings.read',
  'audit.view': 'settings.read',
  'workspaceSettings.read': 'settings.read',
  'workspaceSettings.view': 'settings.read',
  'workspaceSettings.edit': 'settings.write',
  'providers.read': 'integrations.read',
  'providers.view': 'integrations.read',
  'providers.create': 'integrations.write',
  'providers.edit': 'integrations.write',
  'providers.manage': 'integrations.write',
  'permissions.read': 'roles.read',
  'permissions.view': 'roles.read',
};

export function isFullAccessRole(role?: string | null): boolean {
  return Boolean(role && (FULL_ACCESS_ROLES as readonly string[]).includes(role));
}

export function isProtectedRole(role?: string | null): boolean {
  return Boolean(role && (PROTECTED_ROLES as readonly string[]).includes(role));
}

function resolvesThroughAlias(granted: Set<string>, permission: string): boolean {
  const seen = new Set<string>();
  let current = permission;
  while (!seen.has(current)) {
    if (granted.has(current)) return true;
    seen.add(current);
    const alias = PERMISSION_ALIASES[current];
    if (!alias) return false;
    current = alias;
  }
  return false;
}

export function hasPermission(role: string | null | undefined, granted: readonly string[] | undefined, permission: string): boolean {
  if (isFullAccessRole(role) || granted?.includes('*')) return true;
  if (!permission) return false;
  const set = new Set(granted ?? []);
  if (resolvesThroughAlias(set, permission)) return true;
  const [module, action] = permission.split('.');
  if (!module || !action) return false;
  if (action === 'view') return resolvesThroughAlias(set, `${module}.read`);
  if (['create', 'edit', 'assign', 'unassign', 'complete', 'archive', 'restore', 'import', 'upload', 'manage'].includes(action)) {
    return resolvesThroughAlias(set, `${module}.write`) || resolvesThroughAlias(set, `${module}.${action}`);
  }
  if (['export', 'download'].includes(action)) return resolvesThroughAlias(set, `${module}.read`) || resolvesThroughAlias(set, `${module}.${action}`);
  return resolvesThroughAlias(set, `${module}.${action}`);
}

export function hasAnyPermission(role: string | null | undefined, granted: readonly string[] | undefined, ...permissions: string[]): boolean {
  return permissions.some((permission) => hasPermission(role, granted, permission));
}

export function hasAllPermissions(role: string | null | undefined, granted: readonly string[] | undefined, ...permissions: string[]): boolean {
  return permissions.every((permission) => hasPermission(role, granted, permission));
}

export function effectiveDataScope(
  role: string | null | undefined,
  scopes: Record<string, string> | undefined,
  module: string,
  fallback: DataScope = 'own',
): DataScope {
  if (isFullAccessRole(role)) return 'workspace';
  const configured = scopes?.[module] ?? scopes?.default;
  return (DATA_SCOPES as readonly string[]).includes(configured ?? '') ? configured as DataScope : fallback;
}

const p = (...items: string[]): string[] => items;

export interface RoleDefinition {
  name: string;
  description: string;
  responsibilities: string;
  category: string;
  permissions: string[];
  dataScopes: Record<string, DataScope>;
  isSystem: boolean;
  protected: boolean;
}

const workspaceScope: Record<string, DataScope> = { default: 'workspace' };
const ownScope: Record<string, DataScope> = { default: 'own' };
const assignedScope: Record<string, DataScope> = { default: 'assigned' };
const teamScope: Record<string, DataScope> = { default: 'team' };
const sharedScope: Record<string, DataScope> = { default: 'shared' };

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  { name: 'Owner', description: 'Workspace owner with complete access and ownership controls', responsibilities: 'Owns the workspace, billing, ownership transfer, and final administrative authority.', category: 'Administration', permissions: p('billing.read', 'billing.write', 'billing.manage', 'workspaces.read', 'workspaces.write', 'workspaces.configure', 'workspaces.transfer'), dataScopes: workspaceScope, isSystem: true, protected: true },
  { name: 'Admin', description: 'Unrestricted workspace administrator', responsibilities: 'Manages every module, setting, integration, report, and user. Automatically receives all current and future permissions.', category: 'Administration', permissions: p(), dataScopes: workspaceScope, isSystem: true, protected: true },
  { name: 'Super Admin', description: 'Legacy full-access system administrator', responsibilities: 'Retains unrestricted access for backward compatibility.', category: 'Administration', permissions: p(), dataScopes: workspaceScope, isSystem: true, protected: true },
  { name: 'Manager', description: 'Team and operations manager', responsibilities: 'Manages leads, clients, delivery, reports, and team operations with limited finance visibility.', category: 'Operations', permissions: p('leads.read', 'leads.write', 'leads.assign', 'clients.read', 'clients.write', 'followups.read', 'followups.write', 'projects.read', 'projects.write', 'tasks.read', 'tasks.write', 'tasks.assign', 'milestones.read', 'milestones.write', 'timeLogs.read', 'timeLogs.write', 'timeLogs.approve', 'changeRequests.read', 'changeRequests.write', 'changeRequests.approve', 'updates.read', 'updates.write', 'team.read', 'reports.read', 'quotations.read', 'invoices.read', 'payments.read', 'notifications.read'), dataScopes: teamScope, isSystem: true, protected: false },
  { name: 'Team Lead', description: 'Supervises an assigned team', responsibilities: 'Oversees assigned team tasks, deadlines, time logs, and delivery updates.', category: 'Operations', permissions: p('projects.read', 'tasks.read', 'tasks.write', 'tasks.assign', 'timeLogs.read', 'timeLogs.write', 'timeLogs.approve', 'updates.read', 'updates.write', 'team.read', 'reports.read', 'changeRequests.read', 'notifications.read'), dataScopes: teamScope, isSystem: true, protected: false },
  { name: 'Sales Executive', description: 'Manages personal and assigned sales records', responsibilities: 'Handles leads, enquiries, clients, follow-ups, quotations, and sales reporting.', category: 'Sales', permissions: p('leads.read', 'leads.write', 'leads.delete', 'clients.read', 'clients.write', 'followups.read', 'followups.write', 'quotations.read', 'quotations.write', 'reports.read', 'notifications.read', 'enquiryLinks.read', 'enquiryLinks.create', 'enquiryLinks.edit'), dataScopes: ownScope, isSystem: true, protected: false },
  { name: 'Project Manager', description: 'Manages assigned projects and delivery', responsibilities: 'Owns projects, tasks, milestones, time logs, change requests, and delivery reporting.', category: 'Delivery', permissions: p('projects.read', 'projects.write', 'tasks.read', 'tasks.write', 'tasks.assign', 'milestones.read', 'milestones.write', 'timeLogs.read', 'timeLogs.write', 'timeLogs.approve', 'changeRequests.read', 'changeRequests.write', 'changeRequests.approve', 'updates.read', 'updates.write', 'clients.read', 'documents.read', 'documents.write', 'reports.read', 'notifications.read'), dataScopes: assignedScope, isSystem: true, protected: false },
  { name: 'Developer', description: 'Works on assigned development tasks', responsibilities: 'Executes assigned development work, logs time, updates documents, and records changes.', category: 'Delivery', permissions: p('projects.read', 'tasks.read', 'tasks.write', 'timeLogs.read', 'timeLogs.write', 'documents.read', 'documents.write', 'updates.read', 'updates.write', 'changeRequests.read', 'changeRequests.write', 'notifications.read'), dataScopes: assignedScope, isSystem: true, protected: false },
  { name: 'Designer', description: 'Works on assigned design tasks', responsibilities: 'Executes assigned design work and shares design documents and updates.', category: 'Delivery', permissions: p('projects.read', 'tasks.read', 'tasks.write', 'documents.read', 'documents.write', 'documents.upload', 'updates.read', 'updates.write', 'changeRequests.read', 'changeRequests.write', 'notifications.read'), dataScopes: assignedScope, isSystem: true, protected: false },
  { name: 'QA Engineer', description: 'Validates assigned work and defects', responsibilities: 'Tests assigned deliverables, records defects, and validates change requests.', category: 'Delivery', permissions: p('projects.read', 'tasks.read', 'tasks.write', 'documents.read', 'documents.write', 'updates.read', 'updates.write', 'changeRequests.read', 'changeRequests.write', 'notifications.read'), dataScopes: assignedScope, isSystem: true, protected: false },
  { name: 'Finance', description: 'Manages all financial modules', responsibilities: 'Handles quotations, invoices, payments, expenses, and finance reporting with approval separation.', category: 'Finance', permissions: p('quotations.read', 'quotations.write', 'quotations.delete', 'quotations.approve', 'payments.read', 'payments.write', 'payments.delete', 'payments.approve', 'invoices.read', 'invoices.write', 'invoices.delete', 'invoices.approve', 'expenses.read', 'expenses.write', 'expenses.delete', 'expenses.approve', 'clients.read', 'reports.read', 'notifications.read'), dataScopes: workspaceScope, isSystem: true, protected: false },
  { name: 'HR', description: 'Manages onboarding and team administration', responsibilities: 'Views and updates team members, onboarding workflows, documents, and HR reporting.', category: 'Operations', permissions: p('team.read', 'team.write', 'team.create', 'team.edit', 'onboarding.read', 'onboarding.write', 'onboarding.manage', 'documents.read', 'documents.write', 'reports.read', 'notifications.read', 'notifications.write'), dataScopes: teamScope, isSystem: true, protected: false },
  { name: 'Client', description: 'External client portal user', responsibilities: 'Views own projects, milestones, published updates, shared documents, and own change requests.', category: 'External', permissions: p('portal.read', 'portal.write', 'projects.read', 'milestones.read', 'updates.read', 'documents.read', 'documents.download', 'tasks.read', 'changeRequests.read', 'changeRequests.write'), dataScopes: sharedScope, isSystem: true, protected: false },
  { name: 'Viewer', description: 'Read-only workspace access', responsibilities: 'Views approved dashboards, reports, and operational records without making changes.', category: 'Read-only', permissions: p('dashboard.read', 'reports.read', 'projects.read', 'clients.read', 'tasks.read', 'milestones.read', 'updates.read', 'documents.read', 'activities.read', 'notifications.read'), dataScopes: workspaceScope, isSystem: true, protected: false },
  { name: 'Team Member', description: 'Legacy general team member', responsibilities: 'Retains the previous baseline team member access.', category: 'Legacy', permissions: p('leads.read', 'leads.write', 'leads.delete', 'clients.read', 'followups.read', 'followups.write', 'activities.read', 'activities.write', 'notifications.read', 'reports.read'), dataScopes: ownScope, isSystem: true, protected: false },
  { name: 'Workspace Admin', description: 'Legacy workspace administrator', responsibilities: 'Retains broad operational access without system security controls.', category: 'Legacy', permissions: p('leads.read', 'leads.write', 'leads.delete', 'clients.read', 'clients.write', 'clients.delete', 'projects.read', 'projects.write', 'tasks.read', 'tasks.write', 'team.read', 'team.write', 'reports.read', 'settings.read', 'notifications.read'), dataScopes: workspaceScope, isSystem: true, protected: false },
  { name: 'Workspace Member', description: 'Legacy workspace member', responsibilities: 'Retains the previous workspace member baseline.', category: 'Legacy', permissions: p('leads.read', 'clients.read', 'projects.read', 'tasks.read', 'followups.read', 'notifications.read', 'reports.read'), dataScopes: ownScope, isSystem: true, protected: false },
];

export const SHEET_NAMES = [
  'Leads', 'Clients', 'Projects', 'Tasks', 'Milestones', 'FollowUps',
  'Quotations', 'Payments', 'Activities', 'ProjectUpdates', 'Documents',
] as const;

export const DEFAULT_SETTINGS = {
  companyName: 'TeamRefine Solutions',
  notificationEmail: 'manishkumar.sgtu2025@gmail.com',
  currency: 'INR',
  currencySymbol: '₹',
  timezone: 'Asia/Kolkata',
  idPrefixes: { lead: 'LEAD', client: 'CLIENT', project: 'PROJ', task: 'TASK', quotation: 'QUO', payment: 'PAY', milestone: 'MS', followup: 'FU', invoice: 'INV', expense: 'EXP', timeLog: 'TIME', changeRequest: 'CR' },
  notificationSettings: {
    newLead: true, followUpDue: true, followUpOverdue: true,
    projectDeadline: true, taskOverdue: true, clientFeedback: true,
    clientMessage: true, paymentDue: true, invoiceDue: true,
    changeRequestCreated: true, timeLogSubmitted: true,
    emailNotifications: false,
  },
  portalSettings: { allowMilestoneApproval: true, allowFeedback: true, allowMessages: true, allowDocumentDownload: true, defaultExpiryDays: 0 },
  theme: { mode: 'system' as 'light' | 'dark' | 'system', accent: '#2563eb' },
  workspace: { name: 'TeamRefine Solutions', plan: 'Free' as WorkspacePlan, seats: 5, locale: 'en-IN', onboardingComplete: false },
  subscription: { status: 'trialing', renewsAt: null as string | null },
  featureFlags: { timeTracking: true, changeRequests: true, invoicing: true, expenses: true, automation: true, advancedAnalytics: true, mfa: false, workspaces: false },
  limits: { users: 5, projects: 25, clients: 50, storageMb: 1024, apiRequestsPerMinute: 500 },
  integrationSettings: { providers: [] as IntegrationProvider[], twoWaySheets: false },
};

export const SETTINGS_NOTIFICATION_KEYS = Object.keys(DEFAULT_SETTINGS.notificationSettings) as Array<keyof typeof DEFAULT_SETTINGS.notificationSettings>;
export const SETTINGS_PORTAL_BOOLEAN_KEYS = ['allowMilestoneApproval', 'allowFeedback', 'allowMessages', 'allowDocumentDownload'] as const;
export const SETTINGS_ID_PREFIX_KEYS = Object.keys(DEFAULT_SETTINGS.idPrefixes) as Array<keyof typeof DEFAULT_SETTINGS.idPrefixes>;

export const DEFAULT_MILESTONES = [
  'Project Initiation', 'Requirement Gathering', 'UI/UX Design', 'Design Approval',
  'Development', 'Testing', 'Client Review', 'Final Revisions', 'Deployment', 'Project Handover',
] as const;

export type LeadSource = (typeof LEAD_SOURCES)[number];
export type EnquiryType = (typeof ENQUIRY_TYPES)[number];
export type OtpChannel = (typeof OTP_CHANNELS)[number];
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];
export type ClientStatus = (typeof CLIENT_STATUSES)[number];
export type ProjectType = (typeof PROJECT_TYPES)[number];
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type ProjectPriority = (typeof PROJECT_PRIORITIES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type FollowUpType = (typeof FOLLOWUP_TYPES)[number];
export type FollowUpStatus = (typeof FOLLOWUP_STATUSES)[number];
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export type Visibility = (typeof VISIBILITY)[number];
export type Role = (typeof ROLES)[number];
export type Permission = (typeof PERMISSIONS)[number];
export type SheetName = (typeof SHEET_NAMES)[number];
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type ChangeRequestStatus = (typeof CHANGE_REQUEST_STATUSES)[number];
export type TimeLogStatus = (typeof TIME_LOG_STATUSES)[number];
export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];
export type AutomationAction = (typeof AUTOMATION_ACTIONS)[number];
export type WorkspacePlan = (typeof WORKSPACE_PLANS)[number];
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  error?: { code: string; message: string; details?: unknown };
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

export interface QueryOptions {
  page?: number;
  limit?: number;
  sort?: string;
  order?: 'asc' | 'desc';
  search?: string;
  [key: string]: unknown;
}

export interface EnquiryLinkDto {
  id: string;
  label?: string;
  description?: string;
  enquiryType?: EnquiryType;
  url: string;
  isActive: boolean;
  expiresAt?: string | null;
  submissionCount: number;
  createdBy?: string;
  createdAt: string;
}

export interface EnquirySubmissionDto {
  id: string;
  link: string;
  lead: string;
  enquiryType: EnquiryType;
  fullName: string;
  email: string;
  phone: string;
  company?: string;
  serviceType?: string;
  preferredDate?: string | null;
  preferredTime?: string;
  message?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: string;
}

export interface InvoiceLineItemDto {
  description: string;
  quantity: number;
  rate: number;
  amount: number;
}

export interface InvoiceTotalsDto {
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  balance: number;
}

export interface ProjectHealthDto {
  projectId: string;
  name: string;
  score: number;
  level: 'healthy' | 'warning' | 'critical';
  reasons: string[];
}

export interface WorkloadDto {
  userId: string;
  name: string;
  activeTasks: number;
  estimatedHours: number;
  loggedHours: number;
  capacityHours: number;
  utilization: number;
}

export interface WorkflowItemDto {
  id: string;
  type: 'lead' | 'task' | 'followUp' | 'invoice' | 'changeRequest' | 'timeLog';
  title: string;
  dueDate?: string;
  priority?: string;
  status: string;
  href: string;
  owner?: string;
}

export interface AutomationRuleDto {
  id: string;
  name: string;
  trigger: AutomationTrigger;
  actions: { type: AutomationAction; value?: string }[];
  isActive: boolean;
}

export interface IntegrationProviderDto {
  provider: IntegrationProvider;
  name: string;
  description: string;
  category: 'communication' | 'productivity' | 'finance' | 'storage';
  connected: boolean;
  configured: boolean;
  features: string[];
  setupUrl?: string;
}

export interface WorkspaceUsageDto {
  users: { used: number; limit: number };
  projects: { used: number; limit: number };
  clients: { used: number; limit: number };
  storageMb: { used: number; limit: number };
}

export function isDemo(record: { isDemo?: boolean }): boolean {
  return Boolean(record.isDemo);
}
