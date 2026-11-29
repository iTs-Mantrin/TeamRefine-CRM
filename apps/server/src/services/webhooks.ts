import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import { DEFAULT_WORKSPACE_ID } from '@teamrefine/shared';
import { env, isProduction } from '../config/env';
import { logger } from '../config/logger';
import { WebhookDelivery } from '../models/WebhookDelivery';
import { WebhookEndpoint } from '../models/WebhookEndpoint';

const MAX_CAPTURED_TEXT = 4_000;
const MAX_RESPONSE_BYTES = 64_000;
const TIMEOUT_MS = 10_000;

function cryptoKey(): Buffer {
  const key = env.WEBHOOK_ENCRYPTION_KEY || (isProduction ? '' : env.JWT_SECRET);
  if (!key) throw new Error('WEBHOOK_ENCRYPTION_KEY is required');
  return crypto.createHash('sha256').update(key).digest();
}

export function generateApiKey(): string {
  return `tr_live_${crypto.randomBytes(32).toString('base64url')}`;
}

export function hashApiKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

export function generateSigningSecret(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function encryptSecret(secret: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', cryptoKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(value: string): string {
  const [ivText, tagText, encryptedText] = value.split('.');
  if (!ivText || !tagText || !encryptedText) throw new Error('Invalid encrypted webhook secret');
  const decipher = crypto.createDecipheriv('aes-256-gcm', cryptoKey(), Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64url')), decipher.final()]).toString('utf8');
}

function safePayload(value: unknown): Record<string, unknown> {
  try {
    const serialized = JSON.stringify(value);
    return JSON.parse(serialized.slice(0, 20_000)) as Record<string, unknown>;
  } catch {
    return { value: String(value).slice(0, MAX_CAPTURED_TEXT) };
  }
}

function isBlockedIp(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, '').toLowerCase();
  if (ip.includes(':')) {
    if (ip.startsWith('::ffff:')) return isBlockedIp(ip.slice(7));
    return (
      ip === '::' || ip === '::1' ||
      /^f[cd]/.test(ip) ||
      /^fe[89ab]/.test(ip) ||
      /^ff/.test(ip)
    );
  }
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = octets;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 203 && b === 0 && c === 113)
  );
}

async function resolveHostname(hostname: string): Promise<string[]> {
  if (net.isIP(hostname)) return [hostname];
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      dns.lookup(hostname, { all: true, verbatim: true }).then((records) => records.map((record) => record.address)),
      new Promise<string[]>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Webhook DNS lookup timed out')), TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function validateWebhookUrl(url: string): Promise<boolean> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && (isProduction || parsed.protocol !== 'http:')) return false;
    if (parsed.username || parsed.password) return false;
    const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
    if (!hostname) return false;
    const addresses = await resolveHostname(hostname);
    return addresses.length > 0 && addresses.every((address) => !isBlockedIp(address));
  } catch {
    return false;
  }
}

async function readLimitedBody(response: Response, limit: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      size += value.byteLength;
      if (size > limit) throw new Error('Webhook response exceeds size limit');
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8').slice(0, MAX_CAPTURED_TEXT);
}

async function deliver(endpoint: InstanceType<typeof WebhookEndpoint>, event: string, payload: Record<string, unknown>, attempt = 1): Promise<void> {
  const started = Date.now();
  const body = JSON.stringify(payload);
  const workspaceId = (endpoint.get('workspaceId') as string | undefined) ?? DEFAULT_WORKSPACE_ID;
  try {
    if (!(await validateWebhookUrl(endpoint.url))) throw new Error('Webhook URL is not allowed');
    const secret = decryptSecret(endpoint.secretEncrypted);
    const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');
    const response = await fetch(endpoint.url, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'TeamRefine-CRM-Webhooks/1.0',
        'x-teamrefine-event': event,
        'x-teamrefine-signature': `sha256=${signature}`,
        'x-teamrefine-delivery': crypto.randomUUID(),
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) throw new Error('Webhook response exceeds size limit');
    const responseBody = await readLimitedBody(response, MAX_RESPONSE_BYTES);
    const status = response.ok ? 'success' : 'failed';
    await WebhookDelivery.create({ endpoint: endpoint._id, workspaceId,direction: 'outbound', event, status, requestUrl: endpoint.url, payload: safePayload(payload), responseStatus: response.status, responseBody, durationMs: Date.now() - started, attempt });
    endpoint.lastDeliveryAt = new Date();
    endpoint.lastStatus = status;
    endpoint.failureCount = response.ok ? 0 : endpoint.failureCount + 1;
    await endpoint.save({ validateBeforeSave: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await WebhookDelivery.create({ endpoint: endpoint._id, workspaceId,direction: 'outbound', event, status: 'failed', requestUrl: endpoint.url, payload: safePayload(payload), error: message.slice(0, MAX_CAPTURED_TEXT), durationMs: Date.now() - started, attempt });
    endpoint.lastDeliveryAt = new Date();
    endpoint.lastStatus = 'failed';
    endpoint.failureCount += 1;
    await endpoint.save({ validateBeforeSave: false });
  }
}

export function queueWebhookEvent(event: string, payload: Record<string, unknown>): void {
  const workspaceScope = typeof payload.workspaceId === 'string' ? { workspaceId: payload.workspaceId } : {};
  setImmediate(async () => {
    try {
      const endpoints = await WebhookEndpoint.find({ ...workspaceScope, isActive: true, events: { $in: [event, '*'] } }).select('+secretEncrypted');
      await Promise.all(endpoints.map((endpoint) => deliver(endpoint, event, payload)));
    } catch (error) {
      logger.error('Webhook dispatch failed', { event, error: String(error) });
    }
  });
}

export async function sendWebhookTest(endpointId: string): Promise<void> {
  const endpoint = await WebhookEndpoint.findById(endpointId).select('+secretEncrypted');
  if (!endpoint) throw new Error('Webhook endpoint not found');
  await deliver(endpoint, 'integration.test', { event: 'integration.test', occurredAt: new Date().toISOString(), data: { message: 'TeamRefine CRM webhook test' } });
}

export async function recordInboundWebhook(event: string, payload: Record<string, unknown>, requestUrl?: string, workspaceId?: string): Promise<void> {
  await WebhookDelivery.create({ workspaceId: workspaceId ?? DEFAULT_WORKSPACE_ID, direction: 'inbound', event, status: 'received', requestUrl, payload: safePayload(payload), attempt: 1 });
}
