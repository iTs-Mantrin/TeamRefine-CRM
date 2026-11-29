import { logger } from '../config/logger';
import { env } from '../config/env';
import { sendMail, type MailInput } from './email';

export interface DeliveryResult {
  sent: boolean;
  attempts: number;
  error?: string;
}

export async function sendEmailWithRetry(
  input: MailInput,
  maxAttempts = 3,
  transport: (mail: MailInput) => Promise<boolean> = sendMail,
): Promise<DeliveryResult> {
  if (env.NODE_ENV === 'test') {
    return { sent: false, attempts: 0, error: 'Email delivery disabled in test environment' };
  }

  let lastError = '';
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const sent = await transport(input);
      if (sent) return { sent: true, attempts: attempt };
      lastError = 'Email provider declined the message';
    } catch (error) {
      lastError = String(error);
    }
    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }

  logger.warn('Notification email delivery failed', {
    to: input.to,
    subject: input.subject,
    attempts: maxAttempts,
    error: lastError,
  });
  return { sent: false, attempts: maxAttempts, error: lastError.slice(0, 500) };
}
