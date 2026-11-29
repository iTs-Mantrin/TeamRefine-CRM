import { env } from '../config/env';
import { logger } from '../config/logger';

export const WHATSAPP_TIMEOUT_MS = 10_000;

export interface WhatsAppConfig {
  enabled: boolean;
  accessToken: string;
  phoneNumberId: string;
  apiVersion: string;
}

export interface WhatsAppSendResult {
  delivered: boolean;
  messageId?: string;
}

type WhatsAppLogger = Pick<typeof logger, 'warn' | 'error'>;

interface WhatsAppClientDeps {
  fetch?: typeof fetch;
  logger?: WhatsAppLogger;
}

interface WhatsAppRequest {
  messaging_product: 'whatsapp';
  to: string;
  type: 'text';
  text: {
    body: string;
  };
}

interface MetaErrorPayload {
  code?: number | string;
  type?: string;
}

interface MetaResponsePayload {
  messages?: Array<{ id?: string }>;
  error?: MetaErrorPayload;
}

export function whatsappConfigFromEnv(): WhatsAppConfig {
  return {
    enabled: env.WHATSAPP_ENABLED,
    accessToken: env.WHATSAPP_ACCESS_TOKEN,
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
    apiVersion: env.WHATSAPP_API_VERSION,
  };
}

export function isWhatsappConfigured(config: WhatsAppConfig): boolean {
  return Boolean(config.enabled && config.accessToken && config.phoneNumberId && config.apiVersion);
}

export function normalizeWhatsappRecipient(recipient: string): string {
  const digits = recipient
    .trim()
    .replace(/^\+/, '')
    .replace(/^00/, '')
    .replace(/[\s()-]/g, '');

  if (!/^\d+$/.test(digits)) throw new Error('Invalid WhatsApp recipient');

  if (digits.length === 10) {
    if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`;
    throw new Error('Invalid Indian mobile number');
  }

  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return digits;
  }

  if (digits.length >= 8 && digits.length <= 15) return digits;

  throw new Error('Invalid WhatsApp recipient');
}

export function buildWhatsAppTextRequest(recipient: string, body: string, config: WhatsAppConfig): WhatsAppRequest {
  if (!isWhatsappConfigured(config)) throw new Error('WhatsApp is not configured');
  if (!body.trim()) throw new Error('Invalid WhatsApp message');
  return {
    messaging_product: 'whatsapp',
    to: normalizeWhatsappRecipient(recipient),
    type: 'text',
    text: { body: body.trim() },
  };
}

export const buildWhatsAppOtpRequest = buildWhatsAppTextRequest;

export function whatsappEndpoint(config: WhatsAppConfig): string {
  return `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`;
}

async function sendOtpWith(
  config: WhatsAppConfig,
  fetchImpl: typeof fetch,
  clientLogger: WhatsAppLogger,
  recipient: string,
  body: string,
): Promise<WhatsAppSendResult> {
  if (!isWhatsappConfigured(config)) return { delivered: false };

  let request: WhatsAppRequest;
  try {
    request = buildWhatsAppTextRequest(recipient, body, config);
  } catch {
    clientLogger.warn('Meta WhatsApp recipient or message was rejected before delivery');
    return { delivered: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), WHATSAPP_TIMEOUT_MS);
  let response: Response;

  try {
    response = await fetchImpl(whatsappEndpoint(config), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.accessToken}`,
      },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : 'UnknownError';
    if (name === 'AbortError' || name === 'TimeoutError') {
      clientLogger.warn('Meta WhatsApp delivery timed out');
    } else {
      clientLogger.error('Meta WhatsApp delivery failed', { error: name });
    }
    return { delivered: false };
  } finally {
    clearTimeout(timeout);
  }

  const payload = (await response.json().catch(() => null)) as MetaResponsePayload | null;

  if (!response.ok) {
    const status = response.status;
    const metaCode = payload?.error?.code;
    const metaType = payload?.error?.type;
    if (status === 401 || status === 403 || metaCode === 190 || metaCode === '190') {
      clientLogger.warn('Meta WhatsApp credentials were rejected', { status, code: metaCode });
    } else {
      clientLogger.warn('Meta WhatsApp delivery failed', { status, code: metaCode, type: metaType });
    }
    return { delivered: false };
  }

  const messageId = payload?.messages?.[0]?.id;
  if (!messageId) {
    clientLogger.warn('Meta WhatsApp response did not include a message id');
    return { delivered: false };
  }

  return { delivered: true, messageId };
}

export function createWhatsAppClient(config: WhatsAppConfig, deps: WhatsAppClientDeps = {}) {
  const fetchImpl = deps.fetch ?? fetch;
  const clientLogger = deps.logger ?? logger;

  return {
    configured: () => isWhatsappConfigured(config),
    sendOtp: (recipient: string, body: string) => sendOtpWith(config, fetchImpl, clientLogger, recipient, body),
  };
}

const defaultWhatsAppClient = createWhatsAppClient(whatsappConfigFromEnv());

export function whatsappConfigured(): boolean {
  return defaultWhatsAppClient.configured();
}

export function sendWhatsAppOtp(recipient: string, body: string): Promise<WhatsAppSendResult> {
  return defaultWhatsAppClient.sendOtp(recipient, body);
}
