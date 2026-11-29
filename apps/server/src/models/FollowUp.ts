import { Schema, model, type Document, type Model } from 'mongoose';
import { FOLLOWUP_STATUSES, FOLLOWUP_TYPES, LEAD_PRIORITIES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IFollowUp extends Document {
  followUpId: string;
  lead?: Schema.Types.ObjectId;
  client?: Schema.Types.ObjectId;
  type: string;
  dueDate: Date;
  time?: string;
  notes?: string;
  status: string;
  priority: string;
  assignedTo?: Schema.Types.ObjectId;
  completedAt?: Date;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const followUpSchema = new Schema<IFollowUp>(
  {
    followUpId: { type: String, required: true, unique: true, index: true },
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', index: true },
    client: { type: Schema.Types.ObjectId, ref: 'Client', index: true },
    type: { type: String, enum: FOLLOWUP_TYPES, default: 'Phone call' },
    dueDate: { type: Date, required: true, index: true },
    time: String,
    notes: String,
    status: { type: String, enum: FOLLOWUP_STATUSES, default: 'Pending', index: true },
    priority: { type: String, enum: LEAD_PRIORITIES, default: 'Medium' },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    completedAt: Date,
  },
  schemaOptions,
);

followUpSchema.plugin(basePlugin);
followUpSchema.index({ status: 1, dueDate: 1 });

export const FollowUp: Model<IFollowUp> = model<IFollowUp>('FollowUp', followUpSchema);
