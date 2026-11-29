import { Schema, model, type Document, type Model } from 'mongoose';
import { NOTIFICATION_CATEGORIES, NOTIFICATION_PRIORITIES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export const NOTIFICATION_TYPES = [
  'New Lead', 'Lead Assigned', 'Lead Converted', 'Follow-up Due', 'Follow-up Due Soon',
  'Follow-up Overdue', 'Follow-up Completed', 'Follow-up Missed', 'Project Deadline',
  'Project Overdue', 'Project Completed', 'Task Due Soon', 'Task Overdue', 'Task Completed',
  'Milestone Due Soon', 'Milestone Overdue', 'Milestone Completed', 'Payment Due',
  'Payment Overdue', 'Payment Received', 'Payment Reminder', 'Project Update',
  'Client Feedback', 'Revision Request', 'Client Message', 'Document Uploaded',
  'Client Action Required', 'Portal Access', 'Invoice Due', 'Invoice Overdue',
  'Invoice Paid', 'Expense Created', 'Expense Approved', 'Time Log Submitted',
  'Change Request Created', 'Integration', 'Automation', 'Security Alert', 'System',
] as const;

export interface INotification extends Document {
  type: string;
  category: string;
  priority: string;
  title: string;
  message: string;
  audience: 'admin' | 'client';
  recipient?: Schema.Types.ObjectId;
  portalAccess?: Schema.Types.ObjectId;
  entity?: string;
  entityId?: string;
  link?: string;
  dedupeKey?: string;
  read: boolean;
  readAt?: Date;
  emailSent: boolean;
  emailSentAt?: Date;
  emailError?: string;
  emailAttempts: number;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    type: { type: String, default: 'System', index: true },
    category: { type: String, enum: NOTIFICATION_CATEGORIES, default: 'System', index: true },
    priority: { type: String, enum: NOTIFICATION_PRIORITIES, default: 'Normal', index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    audience: { type: String, enum: ['admin', 'client'], default: 'admin', index: true },
    recipient: { type: Schema.Types.ObjectId, ref: 'AdminUser', index: true },
    portalAccess: { type: Schema.Types.ObjectId, ref: 'PortalAccess', index: true },
    entity: String,
    entityId: String,
    link: String,
    dedupeKey: String,
    read: { type: Boolean, default: false, index: true },
    readAt: Date,
    emailSent: { type: Boolean, default: false },
    emailSentAt: Date,
    emailError: String,
    emailAttempts: { type: Number, default: 0 },
  },
  schemaOptions,
);

notificationSchema.plugin(basePlugin);
notificationSchema.index({ audience: 1, recipient: 1, deletedAt: 1, createdAt: -1 });
notificationSchema.index({ audience: 1, recipient: 1, read: 1, deletedAt: 1 });
notificationSchema.index({ category: 1, createdAt: -1 });
notificationSchema.index({ priority: 1, createdAt: -1 });
notificationSchema.index({ entity: 1, entityId: 1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

export const Notification: Model<INotification> = model<INotification>('Notification', notificationSchema);
