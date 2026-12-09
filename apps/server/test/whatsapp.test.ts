import assert from 'node:assert/strict';
import test from 'node:test';
import { envSchema } from '../src/config/envSchema';
import {
  buildWhatsAppTemplateRequest,
  buildWhatsAppTextRequest,
  createWhatsAppClient,
  isWhatsappConfigured,
  normalizeWhatsappRecipient,
  whatsappEndpoint,
  type WhatsAppConfig,
} from '../src/services/whatsapp';
import { deliverOtp } from '../src/services/otp';

function config(overrides: Partial<WhatsAppConfig> = {}): WhatsAppConfig {
  return {
    enabled: true,
    accessToken: 'test-token',
    phoneNumberId: '1412504621949397',
    apiVersion: 'v25.0',
    ...overrides,
  };
}

const silentLogger = { warn() {}, error() {} };

test('builds the plain-text Meta message request from the supplied curl shape', () => {
  const request = buildWhatsAppTextRequest('+91 77018 73425', 'Your Acme verification code is 123456.', config());

  assert.deepEqual(request, {
    messaging_product: 'whatsapp',
    to: '917701873425',
    type: 'text',
    text: { body: 'Your Acme verification code is 123456.' },
  });
  assert.equal(whatsappEndpoint(config()), 'https://graph.facebook.com/v25.0/1412504621949397/messages');
});

test('normalizes Indian and international recipients safely', () => {
  assert.equal(normalizeWhatsappRecipient('9876543210'), '919876543210');
  assert.equal(normalizeWhatsappRecipient('+44 7700 900123'), '447700900123');
  assert.equal(normalizeWhatsappRecipient('0091-98765-43210'), '919876543210');
  assert.throws(() => normalizeWhatsappRecipient('12345'));
});

test('builds a Meta template request with the OTP code and optional button', () => {
  const bodyOnly = buildWhatsAppTemplateRequest('+91 77018 73425', '123456', config(), {
    name: 'otp_auth',
    language: 'en_US',
    includeButton: false,
  });
  assert.deepEqual(bodyOnly, {
    messaging_product: 'whatsapp',
    to: '917701873425',
    type: 'template',
    template: {
      name: 'otp_auth',
      language: { code: 'en_US' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: '123456' }] }],
    },
  });

  const withButton = buildWhatsAppTemplateRequest('7701873425', '654321', config(), {
    name: 'otp_auth',
    language: 'en_US',
    includeButton: true,
  });
  assert.deepEqual(withButton.template.components, [
    { type: 'body', parameters: [{ type: 'text', text: '654321' }] },
    { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: '654321' }] },
  ]);
});

test('posts the OTP text body to Meta and returns the message id', async () => {
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;
  const fetchImpl: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.test' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const client = createWhatsAppClient(config(), { fetch: fetchImpl, logger: silentLogger });
  const result = await client.sendOtp('7701873425', 'Your Acme verification code is 654321.');

  assert.deepEqual(result, { delivered: true, messageId: 'wamid.test' });
  assert.equal(capturedUrl, 'https://graph.facebook.com/v25.0/1412504621949397/messages');
  assert.equal(capturedInit?.method, 'POST');
  const headers = capturedInit?.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer test-token');
  assert.equal(headers['Content-Type'], 'application/json');
  const body = JSON.parse(String(capturedInit?.body));
  assert.deepEqual(body, {
    messaging_product: 'whatsapp',
    to: '917701873425',
    type: 'text',
    text: { body: 'Your Acme verification code is 654321.' },
  });
  assert.equal(body.template, undefined);
});

test('treats rejected Meta credentials as undelivered', async () => {
  const fetchImpl: typeof fetch = async () =>
    new Response(JSON.stringify({ error: { code: 190, type: 'OAuthException' } }), { status: 401 });

  const client = createWhatsAppClient(config(), { fetch: fetchImpl, logger: silentLogger });
  assert.deepEqual(await client.sendOtp('9876543210', 'code'), { delivered: false });
});

test('treats a Meta response without a message id as undelivered', async () => {
  const fetchImpl: typeof fetch = async () =>
    new Response(JSON.stringify({ messages: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  const client = createWhatsAppClient(config(), { fetch: fetchImpl, logger: silentLogger });
  assert.deepEqual(await client.sendOtp('9876543210', 'code'), { delivered: false });
});

test('does not call Meta when WhatsApp is not configured', async () => {
  let called = false;
  const fetchImpl: typeof fetch = async () => {
    called = true;
    throw new Error('should not be called');
  };
  const client = createWhatsAppClient(config({ enabled: false, accessToken: '' }), { fetch: fetchImpl, logger: silentLogger });

  assert.equal(client.configured(), false);
  assert.equal(isWhatsappConfigured(config({ phoneNumberId: '' })), false);
  assert.deepEqual(await client.sendOtp('9876543210', 'code'), { delivered: false });
  assert.equal(called, false);
});

test('env schema requires Meta token and phone number id only when WhatsApp is enabled', () => {
  assert.equal(envSchema.safeParse({ WHATSAPP_ENABLED: 'true' }).success, false);
  assert.equal(
    envSchema.safeParse({
      WHATSAPP_ENABLED: 'true',
      WHATSAPP_ACCESS_TOKEN: 'token',
      WHATSAPP_PHONE_NUMBER_ID: 'phone-id',
    }).success,
    true,
  );
  assert.equal(envSchema.safeParse({ WHATSAPP_ENABLED: 'false' }).success, true);
});

test('sends the real email OTP through the existing mailer', async () => {
  const sent: Parameters<typeof import('../src/services/email').sendMail>[0][] = [];
  const sendMailStub: typeof import('../src/services/email').sendMail = async (input) => {
    sent.push(input);
    return true;
  };

  const result = await deliverOtp('email', 'visitor@example.com', '123456', 'Acme', {
    emailConfigured: () => true,
    sendMail: sendMailStub,
    whatsappConfigured: () => false,
    sendWhatsAppOtp: async () => ({ delivered: false }),
  });

  assert.deepEqual(result, { delivered: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'visitor@example.com');
  assert.match(sent[0].text, /123456/);
});

test('does not expose a dev code when email delivery fails', async () => {
  const result = await deliverOtp('email', 'visitor@example.com', '123456', 'Acme', {
    emailConfigured: () => true,
    sendMail: async () => false,
    whatsappConfigured: () => false,
    sendWhatsAppOtp: async () => ({ delivered: false }),
  });

  assert.deepEqual(result, { delivered: false });
  assert.equal('devCode' in result, false);
});

test('sends the WhatsApp OTP body and never returns a dev code when delivery fails', async () => {
  const bodies: string[] = [];
  const result = await deliverOtp('phone', '9876543210', '123456', 'Acme', {
    emailConfigured: () => false,
    sendMail: async () => false,
    whatsappConfigured: () => true,
    sendWhatsAppOtp: async (_recipient, body) => {
      bodies.push(body);
      return { delivered: false };
    },
    whatsappOtpTemplate: () => null,
    sendWhatsAppTemplateOtp: async () => ({ delivered: false }),
  });

  assert.deepEqual(result, { delivered: false });
  assert.equal('devCode' in result, false);
  assert.match(bodies[0], /123456/);
});

test('returns delivered when Meta accepts the OTP', async () => {
  const result = await deliverOtp('phone', '9876543210', '123456', 'Acme', {
    emailConfigured: () => false,
    sendMail: async () => false,
    whatsappConfigured: () => true,
    sendWhatsAppOtp: async () => ({ delivered: true, messageId: 'wamid.ok' }),
    whatsappOtpTemplate: () => null,
    sendWhatsAppTemplateOtp: async () => ({ delivered: false }),
  });

  assert.deepEqual(result, { delivered: true });
});

test('sends the OTP through the WhatsApp template when one is configured', async () => {
  const template = { name: 'otp_auth', language: 'en_US', includeButton: true };
  let capturedContact = '';
  let capturedCode = '';
  let textSent = false;

  const result = await deliverOtp('phone', '9876543210', '123456', 'Acme', {
    emailConfigured: () => false,
    sendMail: async () => false,
    whatsappConfigured: () => true,
    sendWhatsAppOtp: async () => {
      textSent = true;
      return { delivered: true };
    },
    whatsappOtpTemplate: () => template,
    sendWhatsAppTemplateOtp: async (recipient, code, tpl) => {
      capturedContact = recipient;
      capturedCode = code;
      assert.deepEqual(tpl, template);
      return { delivered: true, messageId: 'wamid.tpl' };
    },
  });

  assert.deepEqual(result, { delivered: true });
  assert.equal(capturedContact, '9876543210');
  assert.equal(capturedCode, '123456');
  assert.equal(textSent, false);
});
