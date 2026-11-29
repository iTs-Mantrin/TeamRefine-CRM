import crypto from 'crypto';
import { Schema, model, type Document, type Model } from 'mongoose';
import { env } from '../config/env';
import { basePlugin, schemaOptions } from './base';

export const PORTAL_SECTIONS = [
  'overview', 'projects', 'milestones', 'tasks', 'updates', 'documents',
  'quotations', 'payments', 'feedback', 'messages', 'notifications',
  'interactions', 'team',
] as const;

export interface IPortalAccess extends Document {
  project: Schema.Types.ObjectId;
  client: Schema.Types.ObjectId;
  tokenHash: string;
  label?: string;
  isActive: boolean;
  expiresAt?: Date;
  allowedSections: string[];
  createdBy?: Schema.Types.ObjectId;
  revokedAt?: Date;
  lastAccessedAt?: Date;
  accessCount: number;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const portalAccessSchema = new Schema<IPortalAccess>(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    client: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    label: String,
    isActive: { type: Boolean, default: true, index: true },
    expiresAt: { type: Date, index: true },
    allowedSections: { type: [String], default: () => [...PORTAL_SECTIONS] },
    revokedAt: Date,
    lastAccessedAt: Date,
    accessCount: { type: Number, default: 0 },
  },
  schemaOptions,
);

portalAccessSchema.plugin(basePlugin);
portalAccessSchema.index({ client: 1, project: 1 });

export function generatePortalToken(): string {
  return crypto.randomBytes(env.PORTAL_TOKEN_BYTES).toString('base64url');
}

export function hashPortalToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export const PortalAccess: Model<IPortalAccess> = model<IPortalAccess>('PortalAccess', portalAccessSchema);
