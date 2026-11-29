import { Schema, model, type Document, type Model } from 'mongoose';
import { TIME_LOG_STATUSES, type TimeLogStatus } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface ITimeLog extends Document {
  code: string;
  project: Schema.Types.ObjectId;
  task?: Schema.Types.ObjectId;
  user: Schema.Types.ObjectId;
  date: Date;
  hours: number;
  description: string;
  billable: boolean;
  status: TimeLogStatus;
  approvedBy?: Schema.Types.ObjectId;
  approvedAt?: Date;
  tags: string[];
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const timeLogSchema = new Schema<ITimeLog>(
  {
    code: { type: String, required: true, unique: true, index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    task: { type: Schema.Types.ObjectId, ref: 'Task' },
    user: { type: Schema.Types.ObjectId, ref: 'AdminUser', required: true },
    date: { type: Date, required: true },
    hours: { type: Number, required: true, min: 0.25, max: 24 },
    description: { type: String, required: true, trim: true },
    billable: { type: Boolean, default: true },
    status: { type: String, enum: TIME_LOG_STATUSES, default: 'Draft' },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    approvedAt: Date,
    tags: { type: [String], default: [] },
  },
  schemaOptions,
);

timeLogSchema.plugin(basePlugin);
timeLogSchema.index({ project: 1, date: -1 });
timeLogSchema.index({ user: 1, date: -1 });
timeLogSchema.index({ status: 1, date: -1 });

export const TimeLog: Model<ITimeLog> = model<ITimeLog>('TimeLog', timeLogSchema);
