import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface MailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: { filename: string; content: Buffer | string; contentType?: string }[];
}

const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const SMTP_GREETING_TIMEOUT_MS = 10_000;
const SMTP_SOCKET_TIMEOUT_MS = 15_000;
const HTTPS_TIMEOUT_MS = 10_000;

let transporter: Transporter | null = null;

function getTransporter() {
  if (env.EMAIL_PROVIDER !== 'smtp' || !env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASSWORD) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE === 'true',
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    });
  }
  return transporter;
}

export async function sendMail(input: MailInput): Promise<boolean> {
  try {
    if (env.EMAIL_PROVIDER === 'resend') {
      if (!env.RESEND_API_KEY) return false;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), HTTPS_TIMEOUT_MS);
      let response: Response;
      try {
        response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: env.EMAIL_FROM,
            to: [input.to],
            subject: input.subject,
            text: input.text,
            ...(input.html ? { html: input.html } : {}),
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
      if (!response.ok) {
        logger.warn('Resend email failed', { status: response.status, body: await response.text() });
        return false;
      }
      return true;
    }

    const tx = getTransporter();
    if (!tx) return false;
    await tx.sendMail({
      from: env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
      attachments: input.attachments,
    });
    return true;
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'ETIMEDOUT' || code === 'ESOCKET' || code === 'ECONNECTION') {
      logger.error(
        'Email delivery failed: could not connect to the SMTP server. On Render, outbound SMTP (ports 25/465/587) is blocked on free web services — use EMAIL_PROVIDER=resend or a paid instance.',
        { code, to: input.to },
      );
    } else {
      logger.error('Email delivery failed', { error: String(error), code, to: input.to });
    }
    return false;
  }
}

export function emailConfigured(): boolean {
  if (env.EMAIL_PROVIDER === 'resend') return Boolean(env.RESEND_API_KEY);
  if (env.EMAIL_PROVIDER === 'smtp') return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD);
  return false;
}
