import { Schema, model, type Document, type Model } from 'mongoose';
import { TASK_PRIORITIES, TASK_STATUSES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface ITask extends Document {
  taskId: string;
  title: string;
  description?: string;
  project: Schema.Types.ObjectId;
  assignedTo?: Schema.Types.ObjectId;
  priority: string;
  estimatedHours?: number;
  startDate?: Date;
  dueDate?: Date;
  status: string;
  completion: number;
  internalNotes?: string;
  clientVisible: boolean;
  reminderSentAt?: Date;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const taskSchema = new Schema<ITask>(
  {
    taskId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true },
    description: String,
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'AdminUser', index: true },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'Medium', index: true },
    estimatedHours: { type: Number, min: 0 },
    startDate: Date,
    dueDate: { type: Date, index: true },
    status: { type: String, enum: TASK_STATUSES, default: 'To Do', index: true },
    completion: { type: Number, min: 0, max: 100, default: 0 },
    internalNotes: String,
    clientVisible: { type: Boolean, default: false, index: true },
    reminderSentAt: Date,
  },
  schemaOptions,
);

taskSchema.plugin(basePlugin);
taskSchema.index({ title: 'text', description: 'text' });

export const Task: Model<ITask> = model<ITask>('Task', taskSchema);
