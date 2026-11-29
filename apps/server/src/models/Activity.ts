import { Schema, model, type Document, type Model } from 'mongoose';
import { ACTIVITY_TYPES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IActivity extends Document {
  activityId: string;
  type: string;
  lead?: Schema.Types.ObjectId;
  client?: Schema.Types.ObjectId;
  project?: Schema.Types.ObjectId;
  summary: string;
  fromStatus?: string;
  toStatus?: string;
  outcome?: string;
  nextAction?: string;
  relatedFollowUp?: Schema.Types.ObjectId;
  date: Date;
  performedBy?: Schema.Types.ObjectId;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const activitySchema = new Schema<IActivity>(
  {
    activityId: { type: String, required: true, unique: true, index: true },
    type: { type: String, enum: ACTIVITY_TYPES, default: 'Note', index: true },
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', index: true },
    client: { type: Schema.Types.ObjectId, ref: 'Client', index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', index: true },
    summary: { type: String, required: true },
    fromStatus: String,
    toStatus: String,
    outcome: String,
    nextAction: String,
    relatedFollowUp: { type: Schema.Types.ObjectId, ref: 'FollowUp' },
    date: { type: Date, default: Date.now, index: true },
    performedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
  },
  schemaOptions,
);

activitySchema.plugin(basePlugin);
activitySchema.index({ lead: 1, date: -1 });
activitySchema.index({ client: 1, date: -1 });

export const Activity: Model<IActivity> = model<IActivity>('Activity', activitySchema);
