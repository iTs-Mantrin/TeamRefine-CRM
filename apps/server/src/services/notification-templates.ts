import { isValidObjectId, type Document, type Model } from 'mongoose';
import { logger } from '../config/logger';
import {
  ChangeRequest,
  Client,
  Document as DocumentModel,
  Expense,
  FollowUp,
  Invoice,
  Lead,
  Milestone,
  Payment,
  PortalAccess,
  PortalInteraction,
  Project,
  Quotation,
  Task,
  TimeLog,
} from '../models';

export interface EmailDetail {
  label: string;
  value: string;
}

export interface NotificationEmailInput {
  type: string;
  title: string;
  message: string;
  companyName: string;
  accent?: string;
  logoUrl?: string;
  link?: string;
  appUrl?: string;
  timestamp?: Date;
  details: EmailDetail[];
}

interface EntityConfig {
  codeField?: string;
  skip: string[];
  paths: string[];
  find: (id: string) => Promise<Record<string, unknown> | null>;
}

const POPULATE_FIELDS = 'name fullName title code email';

const EXCLUDED = new Set([
  '_id', '__v', 'createdAt', 'updatedAt', 'deletedAt', 'isDemo',
  'createdBy', 'updatedBy', 'passwordHash', 'tokenHash', 'passwordResetTokenHash',
  'mfaSecret', 'mfaPendingSecret', 'path', 'receiptPath', 'pdfPath', 'avatar',
  'lastLoginIp', 'lockedUntil', 'failedLoginAttempts', 'resetPasswordToken',
]);

const PRIORITY_FIELDS = [
  'leadId', 'clientId', 'projectId', 'milestoneId', 'taskId', 'followUpId',
  'paymentId', 'documentId', 'quotationId', 'code', 'name', 'fullName', 'title',
  'status', 'type', 'kind', 'description', 'message', 'email', 'phone',
  'dueDate', 'amount', 'budget', 'progress', 'priority', 'assignedTo', 'client',
  'project', 'lead', 'notes',
];

const MONEY_FIELD = /(amount|budget|total|cost|rate|paid|balance|subtotal|discount|tax|price|fee)/i;
const SPECIAL_LABELS: Record<string, string> = {
  id: 'ID', gstin: 'GSTIN', url: 'URL', whatsapp: 'WhatsApp', linkedin: 'LinkedIn',
  email: 'Email', crm: 'CRM', gst: 'GST',
};

function entityConfig<T extends Document>(model: Model<T>, codeField?: string, skip: string[] = []): EntityConfig {
  return {
    codeField,
    skip,
    paths: Object.keys(model.schema.paths),
    find: async (id: string) => {
      const filter: Record<string, unknown> = isValidObjectId(id)
        ? { _id: id }
        : codeField
          ? { [codeField]: id }
          : { _id: id };
      const doc = await model.findOne(filter).populate(POPULATE_FIELDS).lean().exec();
      return doc ? (doc as unknown as Record<string, unknown>) : null;
    },
  };
}

const ENTITIES: Record<string, EntityConfig> = {
  Lead: entityConfig(Lead, 'leadId'),
  Client: entityConfig(Client, 'clientId'),
  Project: entityConfig(Project, 'projectId'),
  Milestone: entityConfig(Milestone, 'milestoneId'),
  FollowUp: entityConfig(FollowUp, 'followUpId'),
  Task: entityConfig(Task, 'taskId'),
  Invoice: entityConfig(Invoice, 'code'),
  Payment: entityConfig(Payment, 'paymentId'),
  Expense: entityConfig(Expense, 'code'),
  TimeLog: entityConfig(TimeLog, 'code'),
  ChangeRequest: entityConfig(ChangeRequest, 'code'),
  Document: entityConfig(DocumentModel, 'documentId', ['path']),
  PortalInteraction: entityConfig(PortalInteraction),
  PortalAccess: entityConfig(PortalAccess, undefined, ['tokenHash']),
  Quotation: entityConfig(Quotation, 'quotationId', ['pdfPath']),
};

function humanize(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2');
  return spaced
    .split(' ')
    .map((word) => SPECIAL_LABELS[word.toLowerCase()] ?? word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function formatValue(value: unknown, currencySymbol: string, key = ''): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) {
    return value.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    const formatted = value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    return MONEY_FIELD.test(key) ? `${currencySymbol}${formatted}` : formatted;
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => formatValue(item, currencySymbol, key))
      .filter(Boolean)
      .join(' · ');
  }
  if (typeof value === 'object') {
    const row = value as Record<string, unknown>;
    const name = row.name ?? row.fullName ?? row.title ?? row.code ?? row.email;
    if (name !== undefined && name !== null && name !== '') return String(name);
    const parts = Object.entries(row)
      .filter(([childKey, childValue]) => childKey !== '_id' && childValue !== null && childValue !== undefined)
      .map(([childKey, childValue]) => `${humanize(childKey)}: ${formatValue(childValue, currencySymbol, childKey)}`);
    return parts.length ? parts.join(', ') : String(row._id ?? '');
  }
  return String(value);
}

export async function resolveNotificationDetails(
  entity?: string,
  entityId?: string,
  currencySymbol = '₹',
): Promise<EmailDetail[]> {
  const config = entity ? ENTITIES[entity] : undefined;
  if (!config || !entityId || entityId === 'import') return [];
  try {
    const doc = await config.find(entityId);
    if (!doc) return [];
    return config.paths
      .filter((key) => !EXCLUDED.has(key) && !config.skip.includes(key))
      .map((key) => ({ key, value: formatValue(doc[key], currencySymbol, key) }))
      .filter((row) => row.value !== '')
      .sort((left, right) => {
        const leftIndex = PRIORITY_FIELDS.indexOf(left.key);
        const rightIndex = PRIORITY_FIELDS.indexOf(right.key);
        return (leftIndex < 0 ? PRIORITY_FIELDS.length : leftIndex) - (rightIndex < 0 ? PRIORITY_FIELDS.length : rightIndex);
      })
      .map((row) => ({ label: humanize(row.key), value: row.value }));
  } catch (error) {
    logger.warn('Could not resolve notification entity details', {
      entity,
      entityId,
      error: String(error),
    });
    return [];
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function detailRowsHtml(details: EmailDetail[]): string {
  return details
    .map(
      (detail, index) => `
        <tr>
          <td style="padding:10px 14px;border-bottom:1px solid #eef1f5;background-color:${index % 2 === 0 ? '#ffffff' : '#fafbfc'};font-size:12px;color:#64748b;width:34%;vertical-align:top;">${escapeHtml(detail.label)}</td>
          <td style="padding:10px 14px;border-bottom:1px solid #eef1f5;background-color:${index % 2 === 0 ? '#ffffff' : '#fafbfc'};font-size:12px;color:#0f172a;word-break:break-word;">${escapeHtml(detail.value)}</td>
        </tr>`,
    )
    .join('');
}

export function renderNotificationEmail(input: NotificationEmailInput): { html: string; text: string } {
  const accent = /^#[0-9a-fA-F]{6}$/.test(input.accent ?? '') ? input.accent! : '#2563eb';
  const company = escapeHtml(input.companyName || 'CRM');
  const type = escapeHtml(input.type);
  const title = escapeHtml(input.title);
  const message = escapeHtml(input.message).replace(/\n/g, '<br />');
  const timestamp = (input.timestamp ?? new Date()).toLocaleString('en-IN', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  });
  const ctaUrl = input.link && input.appUrl
    ? `${input.appUrl.replace(/\/$/, '')}${input.link.startsWith('/') ? input.link : `/${input.link}`}`
    : undefined;

  const logo = input.logoUrl
    ? `<img src="${escapeHtml(input.logoUrl)}" alt="${company}" style="max-height:36px;max-width:160px;display:block;margin-bottom:12px;" />`
    : '';

  const details = input.details.length
    ? `<div style="margin-top:24px;">
         <p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8;">Details</p>
         <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e7ebf0;border-radius:10px;border-collapse:separate;overflow:hidden;">
           <tbody>${detailRowsHtml(input.details)}</tbody>
         </table>
       </div>`
    : '';

  const cta = ctaUrl
    ? `<div style="margin-top:26px;">
         <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background-color:${accent};color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-size:13px;font-weight:600;">View in CRM &rarr;</a>
         <p style="margin:10px 0 0;font-size:11px;color:#94a3b8;word-break:break-all;">${escapeHtml(ctaUrl)}</p>
       </div>`
    : '';

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f6f9;padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background-color:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 10px 30px -18px rgba(15,23,42,.25);">
            <tr>
              <td style="background-color:${accent};padding:24px 30px;color:#ffffff;">
                ${logo}
                <div style="font-size:19px;font-weight:700;letter-spacing:-.02em;">${company}</div>
                <div style="margin-top:4px;font-size:11px;opacity:.85;">CRM Notification</div>
              </td>
            </tr>
            <tr>
              <td style="padding:30px;">
                <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:${accent}1a;color:${accent};font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;">${type}</span>
                <h1 style="margin:16px 0 8px;font-size:21px;line-height:1.3;font-weight:700;letter-spacing:-.02em;">${title}</h1>
                <p style="margin:0;font-size:13px;line-height:1.7;color:#475569;">${message}</p>
                ${details}
                ${cta}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 30px;border-top:1px solid #eef1f5;background-color:#fafbfc;">
                <p style="margin:0;font-size:11px;color:#94a3b8;">Sent ${escapeHtml(timestamp)} &middot; ${company}</p>
                <p style="margin:6px 0 0;font-size:11px;color:#94a3b8;">This is an automated notification. Please do not reply directly to this email.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines = [
    `${input.companyName || 'CRM'} - ${input.type}`,
    '',
    input.title,
    '',
    input.message,
    '',
    ...input.details.map((detail) => `${detail.label}: ${detail.value}`),
    '',
    ...(ctaUrl ? [`View in CRM: ${ctaUrl}`, ''] : []),
    `Sent ${timestamp}`,
    'This is an automated notification. Please do not reply directly to this email.',
  ];

  return { html, text: textLines.join('\n') };
}
