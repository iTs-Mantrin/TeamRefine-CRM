import { Schema, model, type Document, type Model } from 'mongoose';
import { basePlugin, schemaOptions } from './base';

export const INTERACTION_KINDS = ['feedback', 'message', 'revision_request', 'question'] as const;
export const INTERACTION_STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'] as const;
export const INTERACTION_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

export interface IPortalInteraction extends Document {
  kind: string;
  portalAccess: Schema.Types.ObjectId;
  project: Schema.Types.ObjectId;
  client: Schema.Types.ObjectId;
  milestone?: Schema.Types.ObjectId;
  authorName: string;
  authorEmail?: string;
  subject?: string;
  message: string;
  rating?: number;
  priority?: string;
  status: string;
  response?: string;
  respondedBy?: Schema.Types.ObjectId;
  respondedAt?: Date;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const portalInteractionSchema = new Schema<IPortalInteraction>(
  {
    kind: { type: String, enum: INTERACTION_KINDS, required: true, index: true },
    portalAccess: { type: Schema.Types.ObjectId, ref: 'PortalAccess', required: true, index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    client: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    milestone: { type: Schema.Types.ObjectId, ref: 'Milestone' },
    authorName: { type: String, required: true },
    authorEmail: String,
    subject: String,
    message: { type: String, required: true },
    rating: { type: Number, min: 1, max: 5 },
    priority: { type: String, enum: INTERACTION_PRIORITIES },
    status: { type: String, enum: INTERACTION_STATUSES, default: 'Open', index: true },
    response: String,
    respondedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    respondedAt: Date,
  },
  schemaOptions,
);

portalInteractionSchema.plugin(basePlugin);

export const PortalInteraction: Model<IPortalInteraction> = model<IPortalInteraction>('PortalInteraction', portalInteractionSchema);
