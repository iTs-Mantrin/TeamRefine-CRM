import crypto from 'crypto';
import type { OtpChannel } from '@teamrefine/shared';
import { env, isProduction } from '../config/env';
import { emailConfigured, sendMail } from './email';
import { sendWhatsAppOtp, sendWhatsAppTemplateOtp, whatsappConfigured, whatsappOtpTemplateFromEnv, type WhatsAppOtpTemplate } from './whatsapp';

export function normalizeOtpContact(channel: OtpChannel, contact: string): string {
  const value = contact.trim();
  return channel === 'email' ? value.toLowerCase() : value.replace(/[^\d+]/g, '');
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(10 ** (env.OTP_LENGTH - 1), 10 ** env.OTP_LENGTH));
}

function hmacKey(): string {
  if (env.OTP_HMAC_KEY) return env.OTP_HMAC_KEY;
  if (isProduction) throw new Error('OTP_HMAC_KEY is required');
  return env.JWT_SECRET;
}

function hmac(value: string): string {
  return crypto.createHmac('sha256', hmacKey()).update(value).digest('hex');
}

export function hashOtpCode(channel: OtpChannel, contact: string, code: string): string {
  return hmac(`enquiry-otp:${channel}:${normalizeOtpContact(channel, contact)}:${code}`);
}

export function verifyOtpCode(channel: OtpChannel, contact: string, code: string, hash: string): boolean {
  return safeEqual(hashOtpCode(channel, contact, code), hash);
}

export function generateVerificationToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashVerificationToken(token: string): string {
  return hmac(`enquiry-verification:${token}`);
}

export function verifyVerificationToken(token: string, hash: string): boolean {
  return safeEqual(hashVerificationToken(token), hash);
}

export function isOtpExpired(expiresAt: Date, now: number = Date.now()): boolean {
  return expiresAt.getTime() <= now;
}

export function remainingOtpAttempts(attempts: number, maxAttempts: number = env.OTP_MAX_ATTEMPTS): number {
  return Math.max(0, maxAttempts - attempts);
}

export function canVerifyOtp(
  record: { expiresAt: Date; attempts: number },
  now: number = Date.now(),
  maxAttempts: number = env.OTP_MAX_ATTEMPTS,
): boolean {
  return !isOtpExpired(record.expiresAt, now) && record.attempts < maxAttempts;
}

export function isWithinOtpResendCooldown(createdAt: Date, now: number = Date.now(), cooldownMs = 60_000): boolean {
  return createdAt.getTime() > now - cooldownMs;
}

export function canConsumeVerification(
  record: { verificationHash?: string | null; verificationExpiresAt?: Date; consumedAt?: Date },
  now: number = Date.now(),
): boolean {
  return Boolean(
    record.verificationHash &&
    !record.consumedAt &&
    record.verificationExpiresAt &&
    record.verificationExpiresAt.getTime() > now,
  );
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

interface OtpDeliveryDeps {
  emailConfigured: () => boolean;
  sendMail: typeof sendMail;
  whatsappConfigured: () => boolean;
  sendWhatsAppOtp: typeof sendWhatsAppOtp;
  whatsappOtpTemplate: () => WhatsAppOtpTemplate | null;
  sendWhatsAppTemplateOtp: typeof sendWhatsAppTemplateOtp;
}

const defaultOtpDeliveryDeps: OtpDeliveryDeps = {
  emailConfigured,
  sendMail,
  whatsappConfigured,
  sendWhatsAppOtp,
  whatsappOtpTemplate: whatsappOtpTemplateFromEnv,
  sendWhatsAppTemplateOtp,
};

export async function deliverOtp(
  channel: OtpChannel,
  contact: string,
  code: string,
  companyName: string,
  deps: Partial<OtpDeliveryDeps> = {},
): Promise<{ delivered: boolean }> {
  const resolved: OtpDeliveryDeps = { ...defaultOtpDeliveryDeps, ...deps };
  const message = `Your ${companyName} verification code is ${code}. It expires in ${env.OTP_TTL_MINUTES} minutes. Do not share this code with anyone.`;

  if (channel === 'email') {
    if (!resolved.emailConfigured()) return { delivered: false };
    return {
      delivered: await resolved.sendMail({
        to: contact,
        subject: `Your ${companyName} verification code`,
        text: message,
      }),
    };
  }

  if (!resolved.whatsappConfigured()) return { delivered: false };

  const template = resolved.whatsappOtpTemplate();
  if (template) {
    return { delivered: (await resolved.sendWhatsAppTemplateOtp(contact, code, template)).delivered };
  }

  return { delivered: (await resolved.sendWhatsAppOtp(contact, message)).delivered };
}
