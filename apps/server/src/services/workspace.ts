import type { Request } from 'express';
import { DEFAULT_SETTINGS, type WorkspacePlan, type WorkspaceUsageDto } from '@teamrefine/shared';
import { AdminUser } from '../models/AdminUser';
import { Client } from '../models/Client';
import { Document } from '../models/Document';
import { Project } from '../models/Project';
import { Setting } from '../models/Setting';
import { diffObjects, recordAudit } from './audit';

export interface UpdateWorkspaceInput {
  name?: string;
  plan?: WorkspacePlan;
  locale?: string;
  onboardingComplete?: boolean;
  featureFlags?: Record<string, boolean>;
  limits?: Record<string, number>;
  subscription?: Record<string, unknown>;
}

export interface OnboardingStep {
  id: string;
  label: string;
  completed: boolean;
  href: string;
}

export interface OnboardingState {
  steps: OnboardingStep[];
  completed: number;
  total: number;
  percent: number;
  onboardingComplete: boolean;
}

export interface PlanDetails {
  plan: WorkspacePlan;
  name: string;
  pricePerSeat: number;
  includedSeats: number;
  seats: number;
  billableSeats: number;
  monthlyEstimate: number;
  currency: string;
  features: string[];
  limits: Record<string, number>;
  usage: WorkspaceUsageDto;
}

const PLAN_CATALOGUE: Record<WorkspacePlan, { pricePerSeat: number; includedSeats: number; features: string[] }> = {
  Free: {
    pricePerSeat: 0,
    includedSeats: 1,
    features: ['Up to 25 projects', 'Up to 50 clients', 'Core CRM modules', 'Community support'],
  },
  Starter: {
    pricePerSeat: 499,
    includedSeats: 3,
    features: ['Everything in Free', 'Time tracking', 'Change requests', 'Email support'],
  },
  Growth: {
    pricePerSeat: 899,
    includedSeats: 10,
    features: ['Everything in Starter', 'Advanced analytics', 'Automation rules', 'Client portal'],
  },
  Scale: {
    pricePerSeat: 1499,
    includedSeats: 25,
    features: ['Everything in Growth', 'Unlimited projects', 'Priority support', 'Custom limits'],
  },
};

const round = (value: number): number => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

function workspaceOf(setting: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return { ...DEFAULT_SETTINGS.workspace, ...(setting?.workspace ?? {}) } as Record<string, unknown>;
}

async function readSetting(): Promise<Record<string, unknown> | null> {
  const setting = await Setting.findOne({ key: 'main' }).lean();
  return setting as unknown as Record<string, unknown> | null;
}

export async function getUsage(): Promise<WorkspaceUsageDto> {
  const [users, projects, clients, documents, setting] = await Promise.all([
    AdminUser.countDocuments({ deletedAt: null, isActive: true }),
    Project.countDocuments({ deletedAt: null, archived: false }),
    Client.countDocuments({ deletedAt: null }),
    Document.find({ deletedAt: null }).select('size').lean(),
    Setting.findOne({ key: 'main' }).select('limits').lean(),
  ]);

  const limits = { ...DEFAULT_SETTINGS.limits, ...(setting?.limits ?? {}) };
  const storageBytes = documents.reduce((sum, document) => sum + Number(document.size || 0), 0);

  return {
    users: { used: users, limit: Number(limits.users ?? DEFAULT_SETTINGS.limits.users) },
    projects: { used: projects, limit: Number(limits.projects ?? DEFAULT_SETTINGS.limits.projects) },
    clients: { used: clients, limit: Number(limits.clients ?? DEFAULT_SETTINGS.limits.clients) },
    storageMb: {
      used: round(storageBytes / (1024 * 1024)),
      limit: Number(limits.storageMb ?? DEFAULT_SETTINGS.limits.storageMb),
    },
  };
}

export async function getOnboarding(): Promise<OnboardingState> {
  const [setting, users, clients, projects] = await Promise.all([
    readSetting(),
    AdminUser.countDocuments({ deletedAt: null, isActive: true }),
    Client.countDocuments({ deletedAt: null }),
    Project.countDocuments({ deletedAt: null, archived: false }),
  ]);

  const workspace = workspaceOf(setting);
  const integrations = (setting?.integrationSettings ?? {}) as Record<string, unknown>;
  const providersValue = integrations.providers;
  const connectedProviders = Array.isArray(providersValue)
    ? providersValue.length
    : providersValue && typeof providersValue === 'object'
      ? Object.keys(providersValue as Record<string, unknown>).length
      : 0;

  const steps: OnboardingStep[] = [
    {
      id: 'profile',
      label: 'Name your workspace',
      completed: Boolean(String(setting?.companyName ?? DEFAULT_SETTINGS.companyName).trim()),
      href: '/app/settings',
    },
    {
      id: 'team',
      label: 'Invite a teammate',
      completed: users > 1,
      href: '/app/team',
    },
    {
      id: 'clients',
      label: 'Add your first client',
      completed: clients > 0,
      href: '/app/clients',
    },
    {
      id: 'projects',
      label: 'Create your first project',
      completed: projects > 0,
      href: '/app/projects',
    },
    {
      id: 'integrations',
      label: 'Connect an integration',
      completed: connectedProviders > 0 || Boolean(integrations.twoWaySheets),
      href: '/app/integrations',
    },
    {
      id: 'billing',
      label: 'Choose a plan',
      completed: workspace.plan !== 'Free',
      href: '/app/settings',
    },
  ];

  const completed = steps.filter((step) => step.completed).length;
  return {
    steps,
    completed,
    total: steps.length,
    percent: steps.length ? Math.round((completed / steps.length) * 100) : 0,
    onboardingComplete: Boolean(workspace.onboardingComplete),
  };
}

export async function getPlanDetails(plan?: WorkspacePlan): Promise<PlanDetails> {
  const [setting, usage] = await Promise.all([
    Setting.findOne({ key: 'main' }).select('workspace limits currency').lean(),
    getUsage(),
  ]);

  const workspace = workspaceOf(setting as unknown as Record<string, unknown> | null);
  const requested = (plan ?? workspace.plan ?? 'Free') as WorkspacePlan;
  const activePlan = requested in PLAN_CATALOGUE ? requested : 'Free';
  const details = PLAN_CATALOGUE[activePlan];
  const seats = Math.max(
    Number(workspace.seats ?? usage.users.used) || usage.users.used || 1,
    usage.users.used,
  );

  return {
    plan: activePlan,
    name: `${activePlan} plan`,
    pricePerSeat: details.pricePerSeat,
    includedSeats: details.includedSeats,
    seats,
    billableSeats: seats,
    monthlyEstimate: round(seats * details.pricePerSeat),
    currency: String(setting?.currency ?? DEFAULT_SETTINGS.currency),
    features: details.features,
    limits: { ...DEFAULT_SETTINGS.limits, ...(setting?.limits ?? {}) },
    usage,
  };
}

export async function updateWorkspace(input: UpdateWorkspaceInput, req?: Request) {
  let setting = await Setting.findOne({ key: 'main' });
  if (!setting) setting = await Setting.create({ key: 'main' });

  const before = setting.toObject();
  const updates: Record<string, unknown> = {};
  const workspace = workspaceOf(before as unknown as Record<string, unknown>);

  if (input.name !== undefined) workspace.name = input.name;
  if (input.plan !== undefined) workspace.plan = input.plan;
  if (input.locale !== undefined) workspace.locale = input.locale;
  if (input.onboardingComplete !== undefined) workspace.onboardingComplete = input.onboardingComplete;
  updates.workspace = workspace;

  if (input.featureFlags !== undefined) {
    updates.featureFlags = {
      ...DEFAULT_SETTINGS.featureFlags,
      ...(setting.featureFlags ?? {}),
      ...input.featureFlags,
    };
  }
  if (input.limits !== undefined) {
    updates.limits = { ...DEFAULT_SETTINGS.limits, ...(setting.limits ?? {}), ...input.limits };
  }
  if (input.subscription !== undefined) {
    updates.subscription = {
      ...DEFAULT_SETTINGS.subscription,
      ...(setting.subscription ?? {}),
      ...input.subscription,
    };
  }

  Object.assign(setting, updates);
  await setting.save();

  await recordAudit({
    entity: 'Setting',
    entityId: 'main',
    action: 'update',
    req,
    changes: diffObjects(before, setting.toObject()),
  });

  return {
    workspace: workspaceOf(setting.toObject() as unknown as Record<string, unknown>),
    subscription: { ...DEFAULT_SETTINGS.subscription, ...(setting.subscription ?? {}) },
    featureFlags: { ...DEFAULT_SETTINGS.featureFlags, ...(setting.featureFlags ?? {}) },
    limits: { ...DEFAULT_SETTINGS.limits, ...(setting.limits ?? {}) },
  };
}
