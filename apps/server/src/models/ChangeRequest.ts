import { Schema, model, type Document, type Model } from 'mongoose';
import { CHANGE_REQUEST_STATUSES, type ChangeRequestStatus } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IChangeRequest extends Document {
  code: string;
  project: Schema.Types.ObjectId;
  client?: Schema.Types.ObjectId;
  title: string;
  description: string;
  requestedBy?: Schema.Types.ObjectId;
  impact?: string;
  estimatedCost: number;
  estimatedDays: number;
  status: ChangeRequestStatus;
  decidedBy?: Schema.Types.ObjectId;
  decidedAt?: Date;
  decisionNotes?: string;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const changeRequestSchema = new Schema<IChangeRequest>(
  {
    code: { type: String, required: true, unique: true, index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    client: { type: Schema.Types.ObjectId, ref: 'Client' },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    impact: String,
    estimatedCost: { type: Number, default: 0, min: 0 },
    estimatedDays: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: CHANGE_REQUEST_STATUSES, default: 'Pending' },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    decidedAt: Date,
    decisionNotes: String,
  },
  schemaOptions,
);

changeRequestSchema.plugin(basePlugin);
changeRequestSchema.index({ project: 1, status: 1 });
changeRequestSchema.index({ status: 1, createdAt: -1 });

export const ChangeRequest: Model<IChangeRequest> = model<IChangeRequest>('ChangeRequest', changeRequestSchema);
