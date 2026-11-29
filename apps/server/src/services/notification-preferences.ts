import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_FREQUENCIES,
  NOTIFICATION_LEVELS,
} from '@teamrefine/shared';
import { isImportant, type NotificationCategory, type NotificationPriority } from './notification-events';

export type NotificationLevel = (typeof NOTIFICATION_LEVELS)[number];
export type NotificationFrequency = (typeof NOTIFICATION_FREQUENCIES)[number];

export interface CategoryPreference {
  inApp: NotificationLevel;
  email: NotificationLevel;
  frequency: NotificationFrequency;
}

export interface PreferenceUser {
  notificationPreferences?: Record<string, Partial<CategoryPreference>> | null;
}

const LEVELS = new Set<string>(NOTIFICATION_LEVELS);
const FREQUENCIES = new Set<string>(NOTIFICATION_FREQUENCIES);

export function preferenceForCategory(user: PreferenceUser | null | undefined, category: NotificationCategory): CategoryPreference {
  const defaults = DEFAULT_NOTIFICATION_PREFERENCES[category] ?? { inApp: 'all', email: 'important', frequency: 'instant' };
  const stored = user?.notificationPreferences?.[category];
  return {
    inApp: LEVELS.has(stored?.inApp ?? '') ? stored!.inApp! : defaults.inApp,
    email: LEVELS.has(stored?.email ?? '') ? stored!.email! : defaults.email,
    frequency: FREQUENCIES.has(stored?.frequency ?? '') ? stored!.frequency! : defaults.frequency,
  };
}

export function allowsChannel(
  user: PreferenceUser | null | undefined,
  category: NotificationCategory,
  channel: 'inApp' | 'email',
  priority: NotificationPriority,
  options: { requiredSecurity?: boolean } = {},
): boolean {
  if (options.requiredSecurity && channel === 'inApp') return true;
  const preference = preferenceForCategory(user, category);
  if (preference[channel] === 'off') return false;
  if (preference[channel] === 'important' && !isImportant(priority)) return false;
  if (channel === 'email' && preference.frequency === 'off') return false;
  return true;
}

export function sanitizePreferences(input: unknown): Record<string, CategoryPreference> {
  const result = defaultPreferences();
  const source = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  for (const category of NOTIFICATION_CATEGORIES) {
    const value = source[category];
    if (!value || typeof value !== 'object') continue;
    const entry = value as Record<string, unknown>;
    const defaults = result[category];
    result[category] = {
      inApp: LEVELS.has(String(entry.inApp)) ? entry.inApp as NotificationLevel : defaults.inApp,
      email: LEVELS.has(String(entry.email)) ? entry.email as NotificationLevel : defaults.email,
      frequency: FREQUENCIES.has(String(entry.frequency)) ? entry.frequency as NotificationFrequency : defaults.frequency,
    };
  }
  return result;
}

export function defaultPreferences(): Record<string, CategoryPreference> {
  return JSON.parse(JSON.stringify(DEFAULT_NOTIFICATION_PREFERENCES)) as Record<string, CategoryPreference>;
}
