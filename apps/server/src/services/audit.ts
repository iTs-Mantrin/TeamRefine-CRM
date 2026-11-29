import type { Request } from 'express';
import { DEFAULT_WORKSPACE_ID } from '@teamrefine/shared';
import { AuditLog } from '../models/AuditLog';
import { logger } from '../config/logger';
import { queueWebhookEvent } from './webhooks';
import { runAutomations } from './automation';

interface AuditInput {
  entity: string;
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'convert' | 'login' | 'logout' | 'portal' | 'sync' | 'approve' | 'send' | 'view' | 'accept' | 'reject' | 'assign' | 'unassign' | 'grant' | 'revoke';
  req?: Request;
  changes?: { field: string; previous?: unknown; current?: unknown }[];
  actorName?: string;
  target?: string;
  workspaceId?: string;
  metadata?: Record<string, unknown>;
}

export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await AuditLog.create({
      entity: input.entity,
      entityId: input.entityId,
      action: input.action,
      actor: input.req?.user?.id,
      actorName: input.actorName ?? input.req?.user?.name ?? 'System',
      target: input.target,
      workspaceId: input.workspaceId ?? input.req?.user?.workspaceId ?? DEFAULT_WORKSPACE_ID,
      metadata: input.metadata ?? {},
      changes: input.changes ?? [],
      ip: input.req?.ip,
      userAgent: input.req?.headers['user-agent'],
    });
    const eventName = `${input.entity}.${input.action}`;
    queueWebhookEvent(eventName, {
      event: eventName,
      occurredAt: new Date().toISOString(),
      actor: input.actorName ?? input.req?.user?.name ?? 'System',
      entity: input.entity,
      entityId: input.entityId,
      target: input.target,
      workspaceId: input.workspaceId ?? input.req?.user?.workspaceId ?? DEFAULT_WORKSPACE_ID,
      metadata: input.metadata ?? {},
      changes: input.changes ?? [],
    });

    const automatable = ['Lead', 'Project', 'Task', 'Invoice', 'Payment'].includes(input.entity);
    if (automatable && ['create', 'update'].includes(input.action)) {
      const changeValues = Object.fromEntries(
        (input.changes ?? []).map((change) => [change.field, change.current]),
      );
      const statusChanged = 'status' in changeValues;
      const trigger = statusChanged
        ? `${input.entity.toLowerCase()}.status.changed`
        : input.action === 'create'
          ? `${input.entity.toLowerCase()}.created`
          : `${input.entity.toLowerCase()}.updated`;
      const key = input.entity.toLowerCase();
      void runAutomations(trigger, {
        entity: key,
        entityId: input.entityId,
        id: input.entityId,
        [`${key}Id`]: input.entityId,
        ...changeValues,
      }, input.req);
    }
  } catch (error) {
    logger.error('Failed to write audit log', { error: String(error), entity: input.entity });
  }
}

const IGNORED_FIELDS = new Set(['_id', 'id', '__v', 'updatedAt', 'createdAt', 'passwordHash', 'tokenHash']);

export function diffObjects(
  before: unknown,
  after: unknown,
): { field: string; previous?: unknown; current?: unknown }[] {
  const beforeRecord = (before ?? {}) as Record<string, unknown>;
  const afterRecord = (after ?? {}) as Record<string, unknown>;
  const keys = new Set([...Object.keys(beforeRecord), ...Object.keys(afterRecord)]);
  const changes: { field: string; previous?: unknown; current?: unknown }[] = [];
  for (const key of keys) {
    if (IGNORED_FIELDS.has(key)) continue;
    const prev = beforeRecord[key];
    const curr = afterRecord[key];
    if (JSON.stringify(prev) === JSON.stringify(curr)) continue;
    changes.push({ field: key, previous: serialize(prev), current: serialize(curr) });
  }
  return changes;
}

function serialize(value: unknown): unknown {
  if (value == null) return value;
  if (typeof value === 'object') {
    if ('toString' in value && typeof (value as { toString: unknown }).toString === 'function') {
      const str = String(value);
      if (/^[0-9a-fA-F]{24}$/.test(str)) return str;
      if (value instanceof Date) return value.toISOString();
    }
    try {
      return JSON.parse(JSON.stringify(value));
    } catch {
      return String(value);
    }
  }
  return value;
}
