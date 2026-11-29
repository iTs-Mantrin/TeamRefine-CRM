import { google, type sheets_v4 } from 'googleapis';
import { DEFAULT_SETTINGS, SHEET_NAMES, type SheetName } from '@teamrefine/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { Setting } from '../models/Setting';
import { SyncLog } from '../models/SyncLog';
import { Lead } from '../models/Lead';
import { Client } from '../models/Client';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { Milestone } from '../models/Milestone';
import { FollowUp } from '../models/FollowUp';
import { Quotation } from '../models/Quotation';
import { Payment } from '../models/Payment';
import { Activity } from '../models/Activity';
import { ProjectUpdate } from '../models/ProjectUpdate';
import { Document } from '../models/Document';

type AnyRecord = Record<string, any>;
export type SheetsScope = (module: string) => Record<string, unknown>;

const text = (value: unknown): string => {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(', ');
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const obj = value as AnyRecord;
    return text(obj.name ?? obj.title ?? obj.email ?? obj.fullName ?? obj._id ?? '');
  }
  return String(value);
};
const dateText = (value: unknown): string => (value ? new Date(value as string).toISOString() : '');
const num = (value: unknown): number => Number(value ?? 0);

interface SheetDefinition {
  headers: string[];
  map: (doc: AnyRecord) => unknown[];
  fetch: (scope: Record<string, unknown>) => Promise<AnyRecord[]>;
}

const scopeQuery = (filter: Record<string, unknown>, scope: Record<string, unknown>): Record<string, unknown> => ({
  ...filter,
  $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), scope],
});

const sheetModule: Record<SheetName, string> = {
  Leads: 'leads', Clients: 'clients', Projects: 'projects', Tasks: 'tasks',
  Milestones: 'milestones', FollowUps: 'followups', Quotations: 'quotations',
  Payments: 'payments', Activities: 'activities', ProjectUpdates: 'updates', Documents: 'documents',
};

const idField: Record<SheetName, string> = {
  Leads: 'leadId', Clients: 'clientId', Projects: 'projectId', Tasks: 'taskId',
  Milestones: 'milestoneId', FollowUps: 'followUpId', Quotations: 'quotationId',
  Payments: 'paymentId', Activities: 'activityId', ProjectUpdates: 'updateId', Documents: 'documentId',
};

const commonTail = ['Demo', 'Created At', 'Updated At', 'Sync Status', 'Last Synced'];
const tail = (doc: AnyRecord) => [doc.isDemo ? 'DEMO' : '', dateText(doc.createdAt), dateText(doc.updatedAt), 'Synced', new Date().toISOString()];

const definitions: Record<SheetName, SheetDefinition> = {
  Leads: {
    headers: ['ID', 'Full Name', 'Company', 'Email', 'Phone', 'WhatsApp', 'LinkedIn', 'Website', 'Location', 'Business Type', 'Interested Service', 'Budget', 'Source', 'Priority', 'Status', 'Assigned To', 'Last Contact', 'Next Follow-up', 'Notes', 'Tags', ...commonTail],
    map: (d) => [d.leadId, d.fullName, d.company, d.email, d.phone, d.whatsapp, d.linkedin, d.website, d.location, d.businessType, d.interestedService, d.budgetRange, d.source, d.priority, d.status, text(d.assignedTo), dateText(d.lastContactDate), dateText(d.nextFollowUpDate), d.notes, text(d.tags), ...tail(d)],
    fetch: async (scope) => Lead.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  Clients: {
    headers: ['ID', 'Name', 'Company', 'Email', 'Phone', 'WhatsApp', 'Address', 'Website', 'Category', 'Notes', 'Onboarded At', 'Status', 'Source Lead', 'Total Projects', 'Contract Value', 'Total Paid', 'Pending Amount', 'Tags', ...commonTail],
    map: (d) => [d.clientId, d.name, d.company, d.email, d.phone, d.whatsapp, d.address, d.website, d.businessCategory, d.notes, dateText(d.onboardedAt), d.status, text(d.sourceLead), num(d.stats?.totalProjects), num(d.stats?.totalContractValue), num(d.stats?.totalPaid), num(d.stats?.pendingAmount), text(d.tags), ...tail(d)],
    fetch: async (scope) => Client.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  Projects: {
    headers: ['ID', 'Name', 'Client', 'Type', 'Description', 'Requirements', 'Scope', 'Start Date', 'Deadline', 'Completed Date', 'Budget', 'Amount Paid', 'Pending', 'Status', 'Progress %', 'Priority', 'Manager', 'Team', 'Technologies', 'Archived', ...commonTail],
    map: (d) => [d.projectId, d.name, text(d.client), d.type, d.description, d.requirements, d.scope, dateText(d.startDate), dateText(d.expectedDeadline), dateText(d.completedDate), num(d.budget), num(d.amountPaid), num(d.pendingAmount), d.status, num(d.progress), d.priority, text(d.manager), text(d.assignedTeam), text(d.technologies), d.archived ? 'Yes' : 'No', ...tail(d)],
    fetch: async (scope) => Project.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  Tasks: {
    headers: ['ID', 'Title', 'Description', 'Project', 'Assigned To', 'Priority', 'Start Date', 'Due Date', 'Status', 'Completion %', 'Client Visible', 'Internal Notes', ...commonTail],
    map: (d) => [d.taskId, d.title, d.description, text(d.project), text(d.assignedTo), d.priority, dateText(d.startDate), dateText(d.dueDate), d.status, num(d.completion), d.clientVisible ? 'Yes' : 'No', d.internalNotes, ...tail(d)],
    fetch: async (scope) => Task.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  Milestones: {
    headers: ['ID', 'Project', 'Name', 'Description', 'Due Date', 'Status', 'Completed Date', 'Progress %', 'Client Visible', 'Approved', 'Notes', 'Order', ...commonTail],
    map: (d) => [d.milestoneId, text(d.project), d.name, d.description, dateText(d.dueDate), d.status, dateText(d.completedDate), num(d.progress), d.clientVisible ? 'Yes' : 'No', d.approvedByClient ? 'Yes' : 'No', d.notes, num(d.order), ...tail(d)],
    fetch: async (scope) => Milestone.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  FollowUps: {
    headers: ['ID', 'Lead', 'Client', 'Type', 'Due Date', 'Time', 'Notes', 'Status', 'Priority', 'Assigned To', 'Completed At', ...commonTail],
    map: (d) => [d.followUpId, text(d.lead), text(d.client), d.type, dateText(d.dueDate), d.time, d.notes, d.status, d.priority, text(d.assignedTo), dateText(d.completedAt), ...tail(d)],
    fetch: async (scope) => FollowUp.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  Quotations: {
    headers: ['ID', 'Client', 'Project', 'Date', 'Expiry Date', 'Items', 'Subtotal', 'Discount', 'Tax', 'Total', 'Terms', 'Status', 'Accepted At', ...commonTail],
    map: (d) => [d.quotationId, text(d.client), text(d.project), dateText(d.date), dateText(d.expiryDate), (d.items ?? []).map((i: AnyRecord) => `${i.description} x${i.quantity} @${i.unitPrice}`).join('; '), num(d.subtotal), num(d.discount), num(d.tax), num(d.total), d.terms, d.status, dateText(d.acceptedAt), ...tail(d)],
    fetch: async (scope) => Quotation.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  Payments: {
    headers: ['ID', 'Client', 'Project', 'Amount', 'Date', 'Due Date', 'Method', 'Reference', 'Status', 'Confirmed', 'Notes', ...commonTail],
    map: (d) => [d.paymentId, text(d.client), text(d.project), num(d.amount), dateText(d.date), dateText(d.dueDate), d.method, d.transactionRef, d.status, d.confirmed ? 'Yes' : 'No', d.notes, ...tail(d)],
    fetch: async (scope) => Payment.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  Activities: {
    headers: ['ID', 'Type', 'Lead', 'Client', 'Project', 'Summary', 'Outcome', 'Next Action', 'Date', 'Performed By', ...commonTail],
    map: (d) => [d.activityId, d.type, text(d.lead), text(d.client), text(d.project), d.summary, d.outcome, d.nextAction, dateText(d.date), text(d.performedBy), ...tail(d)],
    fetch: async (scope) => Activity.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  ProjectUpdates: {
    headers: ['ID', 'Project', 'Title', 'Description', 'Date', 'Author', 'Visibility', 'Attachments', ...commonTail],
    map: (d) => [d.updateId, text(d.project), d.title, d.description, dateText(d.date), text(d.author), d.visibility, text(d.attachments), ...tail(d)],
    fetch: async (scope) => ProjectUpdate.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
  Documents: {
    headers: ['ID', 'File Name', 'Original Name', 'Type', 'Size (bytes)', 'Category', 'Client', 'Project', 'Visibility', 'Uploaded By', 'Upload Date', ...commonTail],
    map: (d) => [d.documentId, d.name, d.originalName, d.mimeType, num(d.size), d.category, text(d.client), text(d.project), d.visibility, text(d.uploadedBy), dateText(d.createdAt), ...tail(d)],
    fetch: async (scope) => Document.find(scopeQuery({ deletedAt: null }, scope)).lean() as unknown as AnyRecord[],
  },
};

let sheetsClient: sheets_v4.Sheets | null = null;
let spreadsheetId: string | null = null;
let syncChain: Promise<unknown> = Promise.resolve();
let lastSyncAt: string | null = null;

export function invalidateSheetsCache(): void {
  spreadsheetId = null;
}

function columnName(index: number): string {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const remainder = (n - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function getClient(): sheets_v4.Sheets | null {
  if (sheetsClient) return sheetsClient;
  if (!env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !env.GOOGLE_PRIVATE_KEY) return null;
  const auth = new google.auth.JWT({
    email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  sheetsClient = google.sheets({ version: 'v4', auth });
  return sheetsClient;
}

export function enabled(): boolean {
  return env.GOOGLE_SYNC_ENABLED === 'true' && Boolean(getClient());
}

function withRetry<T>(fn: () => Promise<T>, attempts = 3, delay = 500): Promise<T> {
  return fn().catch((error) => {
    if (attempts <= 1) throw error;
    return new Promise<T>((resolve) => setTimeout(resolve, delay))
      .then(() => withRetry(fn, attempts - 1, delay * 2));
  });
}

async function resolveSpreadsheetId(client: sheets_v4.Sheets): Promise<string> {
  if (env.GOOGLE_SPREADSHEET_ID) return env.GOOGLE_SPREADSHEET_ID;
  if (spreadsheetId) return spreadsheetId;
  const setting = await Setting.findOne({ key: 'main' }).lean();
  if (setting?.googleSpreadsheetId) {
    spreadsheetId = setting.googleSpreadsheetId as string;
    return spreadsheetId;
  }
  const response = await withRetry(() =>
    client.spreadsheets.create({
      requestBody: { properties: { title: 'TeamRefine CRM Database' } },
    }),
  );
  spreadsheetId = response.data.spreadsheetId ?? null;
  if (!spreadsheetId) throw new Error('Sheet creation returned no spreadsheet ID');
  await Setting.updateOne({ key: 'main' }, { $set: { googleSpreadsheetId: spreadsheetId } }, { upsert: true });
  logger.info('Created Google spreadsheet', { spreadsheetId });
  return spreadsheetId;
}

async function ensureSheets(client: sheets_v4.Sheets, id: string): Promise<void> {
  const meta = await withRetry(() => client.spreadsheets.get({ spreadsheetId: id }));
  const existing = new Set((meta.data.sheets ?? []).map((s) => s.properties?.title).filter(Boolean));
  const missing = SHEET_NAMES.filter((name) => !existing.has(name));
  if (missing.length) {
    await withRetry(() =>
      client.spreadsheets.batchUpdate({
        spreadsheetId: id,
        requestBody: { requests: missing.map((title) => ({ addSheet: { properties: { title } } })) },
      }),
    );
  }
  for (const sheet of SHEET_NAMES) {
    const range = `${sheet}!A1`;
    await withRetry(() =>
      client.spreadsheets.values.update({
        spreadsheetId: id,
        range,
        valueInputOption: 'RAW',
        requestBody: { values: [definitions[sheet].headers] },
      }),
    );
  }
}

export async function upsertRecord(sheet: SheetName, record: AnyRecord): Promise<boolean> {
  const client = getClient();
  if (!client) return false;
  const definition = definitions[sheet];
  const recordId = String(record[idField[sheet]] ?? record._id ?? '');
  if (!recordId) return false;
  const started = Date.now();
  try {
    const id = await resolveSpreadsheetId(client);
    await ensureSheets(client, id);
    const spreadsheet = await client.spreadsheets.get({ spreadsheetId: id });
    const sheetExists = (spreadsheet.data.sheets ?? []).some((s) => s.properties?.title === sheet);
    if (!sheetExists) {
      await client.spreadsheets.batchUpdate({
        spreadsheetId: id,
        requestBody: { requests: [{ addSheet: { properties: { title: sheet } } }] },
      });
      await client.spreadsheets.values.update({
        spreadsheetId: id,
        range: `${sheet}!A1`,
        valueInputOption: 'RAW',
        requestBody: { values: [definition.headers] },
      });
    }

    const values = await withRetry(async () => {
      const response = await client.spreadsheets.values.get({ spreadsheetId: id, range: `${sheet}!A:A` });
      return (response.data.values ?? []) as string[][];
    });

    const existingRow = values.findIndex((row) => row[0] === recordId);
    const rowValues = [definition.map(record)];
    const lastCol = columnName(definition.headers.length - 1);

    if (existingRow >= 0) {
      const rowNumber = existingRow + 1;
      await withRetry(() =>
        client.spreadsheets.values.update({
          spreadsheetId: id,
          range: `${sheet}!A${rowNumber}:${lastCol}${rowNumber}`,
          valueInputOption: 'RAW',
          requestBody: { values: rowValues },
        }),
      );
    } else {
      await withRetry(() =>
        client.spreadsheets.values.append({
          spreadsheetId: id,
          range: `${sheet}!A:A`,
          valueInputOption: 'RAW',
          insertDataOption: 'INSERT_ROWS',
          requestBody: { values: rowValues },
        }),
      );
    }

    await SyncLog.create({ sheet, recordId, operation: 'upsert', status: 'success', durationMs: Date.now() - started });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Google Sheets upsert failed', { sheet, recordId, error: message });
    await SyncLog.create({ sheet, recordId, operation: 'upsert', status: 'failed', error: message, durationMs: Date.now() - started });
    return false;
  }
}

export function queueSync(sheet: SheetName, record: AnyRecord): void {
  if (!enabled()) return;
  setImmediate(() => {
    syncChain = syncChain.then(() => upsertRecord(sheet, record)).catch((error) => {
      logger.error('Queued sync failed', { error: String(error) });
    });
  });
}

export async function syncAll(scope: SheetsScope, triggeredBy = 'manual'): Promise<{ sheet: string; records: number; success: boolean }[]> {
  if (!enabled()) throw new Error('Google Sheets integration is not configured or disabled');
  const results: { sheet: string; records: number; success: boolean }[] = [];
  await syncChain;
  for (const sheet of SHEET_NAMES) {
    const started = Date.now();
    try {
      const client = getClient()!;
      const id = await resolveSpreadsheetId(client);
      await ensureSheets(client, id);
      const records = await definitions[sheet].fetch(scope(sheetModule[sheet]));
      let synced = 0;
      for (const record of records) {
        if (await upsertRecord(sheet, record)) synced++;
      }
      results.push({ sheet, records: records.length, success: synced === records.length });
      await SyncLog.create({ sheet, operation: 'resync', status: 'success', records: records.length, durationMs: Date.now() - started, triggeredBy });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({ sheet, records: 0, success: false });
      await SyncLog.create({ sheet, operation: 'resync', status: 'failed', error: message, durationMs: Date.now() - started, triggeredBy });
    }
  }
  lastSyncAt = new Date().toISOString();
  return results;
}

export async function sheetsStatus(scope: SheetsScope) {
  const configured = Boolean(env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_PRIVATE_KEY);
  const client = getClient();
  let id = spreadsheetId || env.GOOGLE_SPREADSHEET_ID || '';
  let connected = false;
  let error: string | undefined;

  if (client) {
    try {
      if (!id) {
        const setting = await Setting.findOne({ key: 'main' }).lean();
        id = (setting?.googleSpreadsheetId as string) || '';
      }
      if (id) {
        await client.spreadsheets.get({ spreadsheetId: id, fields: 'spreadsheetId' });
        connected = true;
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  const logs = await SyncLog.find().sort({ createdAt: -1 }).limit(20).lean();
  const counts = await Promise.all(SHEET_NAMES.map(async (sheet) => ({
    sheet,
    crmRecords: await definitions[sheet].fetch(scope(sheetModule[sheet])).then((r) => r.length),
  })));

  return {
    configured,
    enabled: enabled(),
    connected,
    spreadsheetId: id || null,
    spreadsheetName: 'TeamRefine CRM Database',
    lastSyncAt,
    sheets: counts,
    recentLogs: logs,
    error,
    expectedSheets: SHEET_NAMES,
    defaultPrefixes: DEFAULT_SETTINGS.idPrefixes,
  };
}
