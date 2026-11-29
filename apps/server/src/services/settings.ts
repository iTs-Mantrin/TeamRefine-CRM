import type { Request } from 'express';
import {
  DEFAULT_SETTINGS,
  SETTINGS_ID_PREFIX_KEYS,
  SETTINGS_NOTIFICATION_KEYS,
  SETTINGS_PORTAL_BOOLEAN_KEYS,
  WORKSPACE_PLANS,
  type WorkspacePlan,
} from '@teamrefine/shared';
import { env } from '../config/env';
import { Setting } from '../models/Setting';
import { ApiError } from '../utils/apiError';
import { diffObjects, recordAudit } from './audit';
import { emailConfigured } from './email';
import { invalidateSheetsCache } from './sheets';
import { invalidateIdPrefixCache } from '../utils/idGenerator';

export type MainSetting = {
  key: string;
  companyName: string;
  notificationEmail?: string;
  logoUrl?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  website?: string;
  address?: string;
  googleSpreadsheetId?: string;
  currency: string;
  currencySymbol: string;
  timezone: string;
  idPrefixes: Record<string, string>;
  notificationSettings: Record<string, boolean>;
  portalSettings: Record<string, boolean | number>;
  theme: { mode: 'light' | 'dark' | 'system'; accent: string };
  workspace: Record<string, unknown>;
  subscription: Record<string, unknown>;
  featureFlags: Record<string, boolean>;
  limits: Record<string, number>;
  integrationSettings: Record<string, unknown>;
  [key: string]: unknown;
};

const THEME_MODES = new Set(['light', 'dark', 'system']);
const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const asTrim = (v: unknown, max = 500): string | undefined => {
  if (v == null || v === '') return undefined;
  if (typeof v !== 'string') throw ApiError.badRequest('Expected a string value');
  const s = v.trim();
  if (!s) return undefined;
  return s.slice(0, max);
};
const asRequiredTrim = (v: unknown, fallback: string, max = 120): string => asTrim(v, max) ?? fallback;
const asBool = (v: unknown, fallback: boolean): boolean => {
  if (v === undefined) return fallback;
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw ApiError.badRequest('Expected a boolean value');
};
const asInt = (v: unknown, fallback: number, min = 0, max = 3650): number => {
  if (v === undefined || v === null || v === '') return fallback;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw ApiError.badRequest('Expected a numeric value');
  return Math.max(min, Math.min(max, Math.round(n)));
};

function normalizeIdPrefixes(input: unknown): Record<string, string> {
  const out: Record<string, string> = { ...DEFAULT_SETTINGS.idPrefixes };
  if (!isRecord(input)) return out;
  for (const key of SETTINGS_ID_PREFIX_KEYS) {
    const raw = input[key];
    if (raw == null || raw === '') continue;
    if (typeof raw !== 'string') throw ApiError.badRequest(`Invalid prefix for ${String(key)}`);
    const value = raw.trim().replace(/[^A-Za-z0-9_-]/g, '').toUpperCase().slice(0, 12);
    if (value) out[String(key)] = value;
  }
  return out;
}

function normalizeNotificationSettings(input: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = { ...DEFAULT_SETTINGS.notificationSettings };
  if (!isRecord(input)) return out;
  for (const key of SETTINGS_NOTIFICATION_KEYS) {
    if (key in input) out[String(key)] = asBool(input[String(key)], out[String(key)]);
  }
  return out;
}

function normalizePortalSettings(input: unknown): Record<string, boolean | number> {
  const defaults = DEFAULT_SETTINGS.portalSettings as Record<string, boolean | number>;
  const out: Record<string, boolean | number> = { ...defaults };
  if (!isRecord(input)) return out;
  for (const key of SETTINGS_PORTAL_BOOLEAN_KEYS) {
    if (key in input) out[key] = asBool(input[key], Boolean(defaults[key]));
  }
  if ('defaultExpiryDays' in input) out.defaultExpiryDays = asInt(input.defaultExpiryDays, Number(defaults.defaultExpiryDays ?? 0), 0, 365);
  return out;
}

function normalizeTheme(input: unknown): { mode: 'light' | 'dark' | 'system'; accent: string } {
  const out = { ...DEFAULT_SETTINGS.theme };
  if (!isRecord(input)) return out;
  const mode = input.mode;
  if (mode !== undefined) {
    if (typeof mode !== 'string' || !THEME_MODES.has(mode)) throw ApiError.badRequest('Invalid theme mode');
    out.mode = mode as 'light' | 'dark' | 'system';
  }
  const accent = asTrim(input.accent, 20);
  if (accent && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(accent)) out.accent = accent;
  return out;
}

export async function ensureMainSetting() {
  let setting = await Setting.findOne({ key: 'main' });
  if (!setting) setting = await Setting.create({ key: 'main' });
  return setting;
}

export async function getMainSettingLean(): Promise<MainSetting> {
  const setting = await Setting.findOne({ key: 'main' }).lean();
  return ({ key: 'main', ...DEFAULT_SETTINGS, ...(setting ?? {}) } as unknown) as MainSetting;
}

export async function getIdPrefix(key: string): Promise<string> {
  const setting = await getMainSettingLean();
  const prefixes = normalizeIdPrefixes(setting.idPrefixes);
  return prefixes[key] || (DEFAULT_SETTINGS.idPrefixes as Record<string, string>)[key] || key.toUpperCase();
}

export function sanitizeSettingsResponse(setting: Record<string, unknown>) {
  const merged = { ...DEFAULT_SETTINGS, ...setting } as Record<string, unknown>;
  const workspace = isRecord(merged.workspace) ? merged.workspace : {};
  const workspacePlan = workspace.plan as WorkspacePlan;
  return {
    companyName: asRequiredTrim(merged.companyName, DEFAULT_SETTINGS.companyName, 160),
    notificationEmail: asTrim(merged.notificationEmail, 320) ?? '',
    logoUrl: asTrim(merged.logoUrl, 2000) ?? null,
    email: asTrim(merged.email, 320) ?? null,
    phone: asTrim(merged.phone, 40) ?? null,
    whatsapp: asTrim(merged.whatsapp, 40) ?? null,
    website: asTrim(merged.website, 320) ?? null,
    address: asTrim(merged.address, 1000) ?? null,
    googleSpreadsheetId: asTrim(merged.googleSpreadsheetId, 120) ?? null,
    currency: asRequiredTrim(merged.currency, DEFAULT_SETTINGS.currency, 8).toUpperCase(),
    currencySymbol: asRequiredTrim(merged.currencySymbol, DEFAULT_SETTINGS.currencySymbol, 8),
    timezone: asRequiredTrim(merged.timezone, DEFAULT_SETTINGS.timezone, 64),
    idPrefixes: normalizeIdPrefixes(merged.idPrefixes),
    notificationSettings: normalizeNotificationSettings(merged.notificationSettings),
    portalSettings: normalizePortalSettings(merged.portalSettings),
    theme: normalizeTheme(merged.theme),
    workspace: {
      name: asTrim(workspace.name, 120) ?? DEFAULT_SETTINGS.workspace.name,
      plan: WORKSPACE_PLANS.includes(workspacePlan) ? workspacePlan : DEFAULT_SETTINGS.workspace.plan,
      locale: asTrim(workspace.locale, 20) ?? DEFAULT_SETTINGS.workspace.locale,
      onboardingComplete: asBool(workspace.onboardingComplete, DEFAULT_SETTINGS.workspace.onboardingComplete),
    },
    emailConfigured: emailConfigured(),
    googleSheetsConfigured: Boolean(env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_PRIVATE_KEY),
  };
}

export function sanitizePublicSettings(setting: Record<string, unknown> | null) {
  const merged = { ...DEFAULT_SETTINGS, ...(setting ?? {}) } as Record<string, unknown>;
  return {
    companyName: merged.companyName ?? DEFAULT_SETTINGS.companyName,
    logoUrl: merged.logoUrl ?? null,
    currency: merged.currency ?? DEFAULT_SETTINGS.currency,
    currencySymbol: merged.currencySymbol ?? DEFAULT_SETTINGS.currencySymbol,
    timezone: merged.timezone ?? DEFAULT_SETTINGS.timezone,
    theme: normalizeTheme(merged.theme),
  };
}

export async function updateMainSettings(body: unknown, req?: Request) {
  if (!isRecord(body)) throw ApiError.badRequest('Invalid settings payload');
  const setting = await ensureMainSetting();
  const before = setting.toObject();
  const merged = { ...DEFAULT_SETTINGS, ...before } as any;

  const updates: Record<string, unknown> = {};
  if ('companyName' in body) updates.companyName = asRequiredTrim(body.companyName, DEFAULT_SETTINGS.companyName, 160);
  if ('notificationEmail' in body) updates.notificationEmail = asTrim(body.notificationEmail, 320) ?? '';
  if ('logoUrl' in body) updates.logoUrl = asTrim(body.logoUrl, 2000) ?? '';
  if ('email' in body) updates.email = asTrim(body.email, 320) ?? '';
  if ('phone' in body) updates.phone = asTrim(body.phone, 40) ?? '';
  if ('whatsapp' in body) updates.whatsapp = asTrim(body.whatsapp, 40) ?? '';
  if ('website' in body) updates.website = asTrim(body.website, 320) ?? '';
  if ('address' in body) updates.address = asTrim(body.address, 1000) ?? '';
  if ('googleSpreadsheetId' in body) updates.googleSpreadsheetId = asTrim(body.googleSpreadsheetId, 120) ?? '';
  if ('currency' in body) updates.currency = asRequiredTrim(body.currency, DEFAULT_SETTINGS.currency, 8).toUpperCase();
  if ('currencySymbol' in body) updates.currencySymbol = asRequiredTrim(body.currencySymbol, DEFAULT_SETTINGS.currencySymbol, 8);
  if ('timezone' in body) updates.timezone = asRequiredTrim(body.timezone, DEFAULT_SETTINGS.timezone, 64);
  if ('idPrefixes' in body) updates.idPrefixes = normalizeIdPrefixes(body.idPrefixes);
  if ('notificationSettings' in body) updates.notificationSettings = normalizeNotificationSettings(body.notificationSettings);
  if ('portalSettings' in body) updates.portalSettings = normalizePortalSettings(body.portalSettings);
  if ('theme' in body) updates.theme = normalizeTheme(body.theme);

  if ('workspace' in body && isRecord(body.workspace)) {
    const w = body.workspace;
    const plan = (w.plan as WorkspacePlan) && WORKSPACE_PLANS.includes(w.plan as WorkspacePlan) ? (w.plan as WorkspacePlan) : (merged.workspace?.plan ?? 'Free');
    updates.workspace = {
      ...DEFAULT_SETTINGS.workspace,
      ...(merged.workspace ?? {}),
      name: asTrim(w.name, 120) ?? (merged.workspace?.name ?? DEFAULT_SETTINGS.workspace.name),
      locale: asTrim(w.locale, 20) ?? (merged.workspace?.locale ?? DEFAULT_SETTINGS.workspace.locale),
      plan,
    };
  }

  if (Object.keys(updates).length === 0) {
    return sanitizeSettingsResponse(before as any);
  }

  const prevSheetId = String(before.googleSpreadsheetId ?? '');
  Object.assign(setting, updates);
  await setting.save();
  const after = setting.toObject();
  await recordAudit({ entity: 'Setting', entityId: 'main', action: 'update', req, changes: diffObjects(before, after) });

  const nextSheetId = String(after.googleSpreadsheetId ?? '');
  if (prevSheetId !== nextSheetId) invalidateSheetsCache();
  if (JSON.stringify(before.idPrefixes ?? {}) !== JSON.stringify(after.idPrefixes ?? {})) invalidateIdPrefixCache();

  return sanitizeSettingsResponse(after as any);
}
