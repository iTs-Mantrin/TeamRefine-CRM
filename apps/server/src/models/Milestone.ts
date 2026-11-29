import { Schema, model, type Document, type Model } from 'mongoose';
import { MILESTONE_STATUSES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IMilestone extends Document {
  milestoneId: string;
  project: Schema.Types.ObjectId;
  name: string;
  description?: string;
  dueDate?: Date;
  status: string;
  completedDate?: Date;
  progress: number;
  clientVisible: boolean;
  notes?: string;
  order: number;
  approvedByClient: boolean;
  approvedAt?: Date;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const milestoneSchema = new Schema<IMilestone>(
  {
    milestoneId: { type: String, required: true, unique: true, index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    name: { type: String, required: true },
    description: String,
    dueDate: Date,
    status: { type: String, enum: MILESTONE_STATUSES, default: 'Pending' },
    completedDate: Date,
    progress: { type: Number, min: 0, max: 100, default: 0 },
    clientVisible: { type: Boolean, default: true },
    notes: String,
    order: { type: Number, default: 0 },
    approvedByClient: { type: Boolean, default: false },
    approvedAt: Date,
  },
  schemaOptions,
);

milestoneSchema.plugin(basePlugin);
milestoneSchema.index({ project: 1, order: 1 });

export const Milestone: Model<IMilestone> = model<IMilestone>('Milestone', milestoneSchema);
