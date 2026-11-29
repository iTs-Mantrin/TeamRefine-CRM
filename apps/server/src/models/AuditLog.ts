import { Schema, model, type Document, type Model } from 'mongoose';
import { DEFAULT_WORKSPACE_ID } from '@teamrefine/shared';

export interface IAuditLog extends Document {
  entity: string;
  entityId: string;
  action: string;
  actor?: Schema.Types.ObjectId;
  actorName?: string;
  target?: string;
  workspaceId: string;
  metadata?: Record<string, unknown>;
  changes: { field: string; previous?: unknown; current?: unknown }[];
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    entity: { type: String, required: true, index: true },
    entityId: { type: String, required: true, index: true },
    action: { type: String, enum: ['create', 'update', 'delete', 'convert', 'login', 'logout', 'portal', 'sync', 'approve', 'send', 'view', 'accept', 'reject', 'assign', 'unassign', 'grant', 'revoke'], required: true, index: true },
    actor: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    actorName: String,
    target: String,
    workspaceId: { type: String, default: DEFAULT_WORKSPACE_ID, index: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
    changes: { type: Schema.Types.Mixed, default: [] },
    ip: String,
    userAgent: String,
  },
  { timestamps: true },
);

auditLogSchema.index({ entity: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ workspaceId: 1, createdAt: -1 });

export const AuditLog: Model<IAuditLog> = model<IAuditLog>('AuditLog', auditLogSchema);
