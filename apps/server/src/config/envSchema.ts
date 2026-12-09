import path from 'path';
import { z } from 'zod';

const DEFAULT_CLIENT_URL = 'http://localhost:5173';
const DEFAULT_MONGODB_URI = 'mongodb://127.0.0.1:27017/teamrefine_crm';
const PLACEHOLDER_SECRET = /(?:change[-_]?me|replace|example|local[-_]?dev|your[-_])/i;

export const envSchema = z
  .object({
    PORT: z.coerce.number().default(5000),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    CLIENT_URL: z.string().default(DEFAULT_CLIENT_URL),
    MONGODB_URI: z.string().default(DEFAULT_MONGODB_URI),
    JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters').default('teamrefine-local-dev-secret-change-me'),
    JWT_EXPIRES_IN: z.string().default('8h'),
    JWT_REFRESH_SECRET: z.string().min(16).default('teamrefine-local-refresh-secret-change-me'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
    MFA_ISSUER: z.string().default('TeamRefine CRM'),
    MFA_TOKEN_EXPIRES_IN: z.string().default('5m'),
    BCRYPT_ROUNDS: z.coerce.number().default(12),
    WEBHOOK_ENCRYPTION_KEY: z.string().optional().default(''),
    SEED_ADMIN_EMAIL: z.string().email().default('admin@teamrefinesolutions.com'),
    SEED_ADMIN_PASSWORD: z.string().min(8).default('ChangeMe123!'),
    GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().optional().default(''),
    GOOGLE_PRIVATE_KEY: z.string().optional().default(''),
    GOOGLE_SPREADSHEET_ID: z.string().optional().default(''),
    GOOGLE_SYNC_ENABLED: z.enum(['true', 'false']).default('false'),
    EMAIL_PROVIDER: z.enum(['smtp', 'resend', 'none']).default('none'),
    SMTP_HOST: z.string().optional().default(''),
    SMTP_PORT: z.coerce.number().default(587),
    SMTP_SECURE: z.enum(['true', 'false']).default('false'),
    SMTP_USER: z.string().optional().default(''),
    SMTP_PASSWORD: z.string().optional().default(''),
    EMAIL_FROM: z.string().default('TeamRefine CRM <no-reply@teamrefinesolutions.com>'),
    RESEND_API_KEY: z.string().optional().default(''),
    PORTAL_BASE_URL: z.string().optional(),
    PORTAL_TOKEN_BYTES: z.coerce.number().default(32),
    ENQUIRY_BASE_URL: z.string().optional(),
    OTP_LENGTH: z.coerce.number().int().min(4).max(8).default(6),
    OTP_TTL_MINUTES: z.coerce.number().int().positive().default(10),
    OTP_VERIFICATION_TTL_MINUTES: z.coerce.number().int().positive().default(30),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
    OTP_HMAC_KEY: z.string().optional().default(''),
    WHATSAPP_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
    WHATSAPP_ACCESS_TOKEN: z.string().optional().default(''),
    WHATSAPP_PHONE_NUMBER_ID: z.string().optional().default(''),
    WHATSAPP_API_VERSION: z.string().regex(/^v\d+(?:\.\d+)?$/).default('v25.0'),
    WHATSAPP_OTP_TEMPLATE: z.string().optional().default(''),
    WHATSAPP_OTP_TEMPLATE_LANG: z.string().optional().default('en_US'),
    WHATSAPP_OTP_TEMPLATE_BUTTON: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
    UPLOAD_DIR: z.string().default(path.resolve(process.cwd(), 'uploads')),
    BACKUP_DIR: z.string().default(path.resolve(process.cwd(), 'backups')),
    BACKUP_RETENTION_DAYS: z.coerce.number().int().nonnegative().default(7),
    MONITORING_TOKEN: z.string().optional().default(''),
  })
  .superRefine((value, ctx) => {
    const addIssue = (key: string, message: string) => ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [key],
      message,
    });

    if (value.WHATSAPP_ENABLED) {
      const required: Array<'WHATSAPP_ACCESS_TOKEN' | 'WHATSAPP_PHONE_NUMBER_ID'> = [
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_PHONE_NUMBER_ID',
      ];
      for (const key of required) {
        if (!value[key]) addIssue(key, `${key} is required when WHATSAPP_ENABLED=true`);
      }
    }

    if (value.NODE_ENV !== 'production') return;

    for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET'] as const) {
      if (PLACEHOLDER_SECRET.test(value[key])) addIssue(key, `${key} must not be a placeholder in production`);
    }
    if (value.MONGODB_URI === DEFAULT_MONGODB_URI) addIssue('MONGODB_URI', 'MONGODB_URI must not use the development default in production');
    if (value.CLIENT_URL === DEFAULT_CLIENT_URL) addIssue('CLIENT_URL', 'CLIENT_URL must not use the development default in production');
    for (const key of ['OTP_HMAC_KEY', 'WEBHOOK_ENCRYPTION_KEY', 'MONITORING_TOKEN'] as const) {
      if (!value[key].trim()) addIssue(key, `${key} is required in production`);
    }
  })
  .transform((value) => {
    const clientUrl = value.CLIENT_URL.replace(/\/+$/, '');
    return {
      ...value,
      PORTAL_BASE_URL: (value.PORTAL_BASE_URL || `${clientUrl}/portal`).replace(/\/+$/, ''),
      ENQUIRY_BASE_URL: (value.ENQUIRY_BASE_URL || `${clientUrl}/enquiry`).replace(/\/+$/, ''),
    };
  });
