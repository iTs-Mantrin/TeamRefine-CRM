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

export interface WhatsAppOtpTemplate {
  name: string;
  language: string;
  includeButton: boolean;
}

type WhatsAppLogger = Pick<typeof logger, 'warn' | 'error'>;

interface WhatsAppClientDeps {
  fetch?: typeof fetch;
  logger?: WhatsAppLogger;
}

interface WhatsAppTextRequest {
  messaging_product: 'whatsapp';
  to: string;
  type: 'text';
  text: {
    body: string;
  };
}

type TemplateParameter = { type: 'text'; text: string };

type TemplateComponent =
  | { type: 'body'; parameters: TemplateParameter[] }
  | { type: 'button'; sub_type: 'url'; index: string; parameters: TemplateParameter[] };

interface WhatsAppTemplateRequest {
  messaging_product: 'whatsapp';
  to: string;
  type: 'template';
  template: {
    name: string;
    language: { code: string };
    components: TemplateComponent[];
  };
}

type WhatsAppRequest = WhatsAppTextRequest | WhatsAppTemplateRequest;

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

export function buildWhatsAppTextRequest(recipient: string, body: string, config: WhatsAppConfig): WhatsAppTextRequest {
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

export function buildWhatsAppTemplateRequest(
  recipient: string,
  code: string,
  config: WhatsAppConfig,
  template: WhatsAppOtpTemplate,
): WhatsAppTemplateRequest {
  if (!isWhatsappConfigured(config)) throw new Error('WhatsApp is not configured');
  if (!template.name) throw new Error('WhatsApp OTP template is not configured');
  const value = code.trim();
  if (!value) throw new Error('Invalid WhatsApp template code');

  const components: TemplateComponent[] = [
    { type: 'body', parameters: [{ type: 'text', text: value }] },
  ];
  if (template.includeButton) {
    components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: value }] });
  }

  return {
    messaging_product: 'whatsapp',
    to: normalizeWhatsappRecipient(recipient),
    type: 'template',
    template: {
      name: template.name,
      language: { code: template.language },
      components,
    },
  };
}

export function whatsappEndpoint(config: WhatsAppConfig): string {
  return `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`;
}

async function postRequest(
  config: WhatsAppConfig,
  fetchImpl: typeof fetch,
  clientLogger: WhatsAppLogger,
  build: () => WhatsAppRequest,
): Promise<WhatsAppSendResult> {
  if (!isWhatsappConfigured(config)) return { delivered: false };

  let request: WhatsAppRequest;
  try {
    request = build();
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
    sendOtp: (recipient: string, body: string) =>
      postRequest(config, fetchImpl, clientLogger, () => buildWhatsAppTextRequest(recipient, body, config)),
    sendTemplateOtp: (recipient: string, code: string, template: WhatsAppOtpTemplate) =>
      postRequest(config, fetchImpl, clientLogger, () => buildWhatsAppTemplateRequest(recipient, code, config, template)),
  };
}

const defaultWhatsAppClient = createWhatsAppClient(whatsappConfigFromEnv());

export function whatsappConfigured(): boolean {
  return defaultWhatsAppClient.configured();
}

export function whatsappOtpTemplateFromEnv(): WhatsAppOtpTemplate | null {
  if (!env.WHATSAPP_OTP_TEMPLATE) return null;
  return {
    name: env.WHATSAPP_OTP_TEMPLATE,
    language: env.WHATSAPP_OTP_TEMPLATE_LANG || 'en_US',
    includeButton: env.WHATSAPP_OTP_TEMPLATE_BUTTON,
  };
}

export function sendWhatsAppOtp(recipient: string, body: string): Promise<WhatsAppSendResult> {
  return defaultWhatsAppClient.sendOtp(recipient, body);
}

export function sendWhatsAppTemplateOtp(recipient: string, code: string, template: WhatsAppOtpTemplate): Promise<WhatsAppSendResult> {
  return defaultWhatsAppClient.sendTemplateOtp(recipient, code, template);
}
