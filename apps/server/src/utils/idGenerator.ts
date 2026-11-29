import mongoose, { Schema } from 'mongoose';
import { DEFAULT_SETTINGS } from '@teamrefine/shared';
import { Setting } from '../models/Setting';

const counterSchema = new Schema({ _id: { type: String }, seq: { type: Number, default: 0 } }, { timestamps: false });
const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

const DEFAULT_PREFIXES = DEFAULT_SETTINGS.idPrefixes as Record<string, string>;
const PREFIX_BY_DEFAULT_VALUE = new Map(Object.entries(DEFAULT_PREFIXES).map(([key, value]) => [String(value).toUpperCase(), key]));
let cachedPrefixes: Record<string, string> | null = null;
let cachedAt = 0;
const PREFIX_CACHE_MS = 30_000;

async function resolvePrefix(prefixOrKey: string): Promise<string> {
  const normalized = String(prefixOrKey || '').toUpperCase();
  const key = (DEFAULT_PREFIXES[prefixOrKey] ? prefixOrKey : PREFIX_BY_DEFAULT_VALUE.get(normalized));
  if (!key) return normalized || 'GEN';

  if (!cachedPrefixes || Date.now() - cachedAt > PREFIX_CACHE_MS) {
    try {
      const setting = await Setting.findOne({ key: 'main' }).select('idPrefixes').lean() as { idPrefixes?: Record<string, string> } | null;
      cachedPrefixes = { ...DEFAULT_PREFIXES, ...(setting?.idPrefixes ?? {}) };
    } catch {
      cachedPrefixes = { ...DEFAULT_PREFIXES };
    }
    cachedAt = Date.now();
  }
  const resolved = cachedPrefixes[key] || DEFAULT_PREFIXES[key] || normalized;
  return String(resolved).toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12) || normalized;
}

export function invalidateIdPrefixCache(): void {
  cachedPrefixes = null;
  cachedAt = 0;
}

export async function nextId(prefix: string): Promise<string> {
  const resolvedPrefix = await resolvePrefix(prefix);
  const year = new Date().getFullYear();
  const key = `${resolvedPrefix}-${year}`;
  const counter = await Counter.findByIdAndUpdate(
    key,
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  const seq = (counter as { seq?: number } | null)?.seq ?? 1;
  return `${resolvedPrefix}-${year}-${String(seq).padStart(4, '0')}`;
}
