import { INTEGRATION_PROVIDERS, type IntegrationProvider, type IntegrationProviderDto } from '@teamrefine/shared';
import { env } from '../config/env';
import { Setting } from '../models/Setting';
import { ApiError } from '../utils/apiError';
import { recordAudit } from './audit';

type ProviderConfig = Record<string, string | number | boolean>;

export const PROVIDER_CATALOG: IntegrationProviderDto[] = [
  {
    provider: 'gmail',
    name: 'Gmail',
    description: 'Send lead, follow-up, and project notifications through a Gmail-backed mailbox.',
    category: 'communication',
    connected: false,
    configured: false,
    features: ['Outbound email', 'Lead notifications', 'Follow-up reminders'],
    setupUrl: '/settings/integrations/gmail',
  },
  {
    provider: 'outlook',
    name: 'Outlook',
    description: 'Deliver CRM correspondence and reminders through a Microsoft Outlook mailbox.',
    category: 'communication',
    connected: false,
    configured: false,
    features: ['Outbound email', 'Project updates', 'Invoice reminders'],
    setupUrl: '/settings/integrations/outlook',
  },
  {
    provider: 'whatsapp',
    name: 'WhatsApp',
    description: 'Reach leads and clients on WhatsApp for follow-ups and status updates.',
    category: 'communication',
    connected: false,
    configured: false,
    features: ['Lead outreach', 'Follow-up messages', 'Client updates'],
    setupUrl: '/settings/integrations/whatsapp',
  },
  {
    provider: 'calendar',
    name: 'Calendar',
    description: 'Keep lead meetings, follow-ups, and project milestones in sync with a shared calendar.',
    category: 'productivity',
    connected: false,
    configured: false,
    features: ['Meeting reminders', 'Follow-up scheduling', 'Milestone due dates'],
    setupUrl: '/settings/integrations/calendar',
  },
  {
    provider: 'googleSheets',
    name: 'Google Sheets',
    description: 'Mirror CRM records to spreadsheets for reporting and offline collaboration.',
    category: 'productivity',
    connected: false,
    configured: false,
    features: ['Lead sync', 'Project sync', 'Scheduled export'],
    setupUrl: '/settings/integrations/google-sheets',
  },
  {
    provider: 'eSignature',
    name: 'E-Signature',
    description: 'Request and track electronic signatures on proposals and client documents.',
    category: 'productivity',
    connected: false,
    configured: false,
    features: ['Proposal signing', 'Signature status', 'Document audit trail'],
    setupUrl: '/settings/integrations/e-signature',
  },
  {
    provider: 'accounting',
    name: 'Accounting',
    description: 'Export invoices, payments, and expenses to the accounting ledger.',
    category: 'finance',
    connected: false,
    configured: false,
    features: ['Invoice export', 'Payment reconciliation', 'Expense sync'],
    setupUrl: '/settings/integrations/accounting',
  },
];

export const PROVIDER_ENV_KEYS: Record<IntegrationProvider, string[]> = {
  gmail: ['EMAIL_PROVIDER'],
  outlook: ['EMAIL_PROVIDER'],
  whatsapp: ['WHATSAPP_TOKEN'],
  calendar: ['GOOGLE_CALENDAR_ID'],
  googleSheets: ['GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_SPREADSHEET_ID'],
  eSignature: ['ESIGNATURE_TOKEN'],
  accounting: ['ACCOUNTING_TOKEN'],
};

function assertProvider(provider: string): IntegrationProvider {
  if (!INTEGRATION_PROVIDERS.includes(provider as IntegrationProvider)) {
    throw ApiError.notFound(`Unknown integration provider: ${provider}`);
  }
  return provider as IntegrationProvider;
}

function isConfigured(provider: IntegrationProvider): boolean {
  return PROVIDER_ENV_KEYS[provider].every((key) => {
    const value = String(process.env[key] ?? (env as unknown as Record<string, unknown>)[key] ?? '').trim();
    if (!value) return false;
    if (key === 'EMAIL_PROVIDER') return value !== 'none';
    return true;
  });
}

function normalizeStored(value: unknown): Record<string, ProviderConfig> {
  if (Array.isArray(value)) {
    return Object.fromEntries(value
      .filter((item): item is IntegrationProvider => INTEGRATION_PROVIDERS.includes(item as IntegrationProvider))
      .map((item) => [item, {}]));
  }
  if (!value || typeof value !== 'object') return {};
  const result: Record<string, ProviderConfig> = {};
  for (const [key, config] of Object.entries(value as Record<string, unknown>)) {
    if (!INTEGRATION_PROVIDERS.includes(key as IntegrationProvider)) continue;
    result[key] = config && typeof config === 'object' && !Array.isArray(config)
      ? config as ProviderConfig
      : {};
  }
  return result;
}

async function readStoredProviders(): Promise<Record<string, ProviderConfig>> {
  const setting = await Setting.collection.findOne({ key: 'main' }, { projection: { integrationSettings: 1 } });
  const stored = (setting as unknown as { integrationSettings?: { providers?: unknown } } | null)?.integrationSettings?.providers;
  return normalizeStored(stored);
}

async function writeStoredProviders(providers: Record<string, ProviderConfig>): Promise<void> {
  await Setting.collection.updateOne(
    { key: 'main' },
    { $set: { 'integrationSettings.providers': providers, updatedAt: new Date() } },
    { upsert: true },
  );
}

export async function providerStatus(): Promise<IntegrationProviderDto[]> {
  const stored = await readStoredProviders();
  return PROVIDER_CATALOG.map((item) => ({
    ...item,
    connected: Object.prototype.hasOwnProperty.call(stored, item.provider),
    configured: isConfigured(item.provider),
  }));
}

export async function connectProvider(provider: string, config: Record<string, unknown>, req?: any) {
  const key = assertProvider(provider);
  const cleanConfig: ProviderConfig = {};
  for (const [name, value] of Object.entries(config ?? {})) {
    if (!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(name)) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      cleanConfig[name] = typeof value === 'string' ? value.slice(0, 2000) : value;
    }
  }
  const providers = await readStoredProviders();
  providers[key] = { ...cleanConfig, connectedAt: new Date().toISOString() };
  await writeStoredProviders(providers);
  await recordAudit({
    entity: 'IntegrationProvider', entityId: key, action: 'update', req,
    changes: [{ field: 'connected', previous: false, current: true }],
  });
  return { provider: key, connected: true, configured: isConfigured(key) };
}

export async function disconnectProvider(provider: string, req?: any) {
  const key = assertProvider(provider);
  const providers = await readStoredProviders();
  const existed = Object.prototype.hasOwnProperty.call(providers, key);
  delete providers[key];
  await writeStoredProviders(providers);
  await recordAudit({
    entity: 'IntegrationProvider', entityId: key, action: 'update', req,
    changes: [{ field: 'connected', previous: existed, current: false }],
  });
  return { provider: key, connected: false };
}

export async function syncProvider(provider: string): Promise<{
  provider: IntegrationProvider;
  queued: true;
  mode: 'adapter' | 'not-configured';
}> {
  const key = assertProvider(provider);
  return { provider: key, queued: true, mode: isConfigured(key) ? 'adapter' : 'not-configured' };
}
