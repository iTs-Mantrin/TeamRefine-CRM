import { Schema, model, type Document, type Model } from 'mongoose';
import { PROJECT_PRIORITIES, PROJECT_STATUSES, PROJECT_TYPES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IProject extends Document {
  projectId: string;
  name: string;
  client: Schema.Types.ObjectId;
  type: string;
  description?: string;
  requirements?: string;
  scope?: string;
  startDate?: Date;
  expectedDeadline?: Date;
  completedDate?: Date;
  budget: number;
  amountPaid: number;
  pendingAmount: number;
  status: string;
  progress: number;
  priority: string;
  assignedTeam: Schema.Types.ObjectId[];
  manager?: Schema.Types.ObjectId;
  technologies: string[];
  internalNotes?: string;
  clientVisibleNotes?: string;
  portalAccess?: Schema.Types.ObjectId;
  archived: boolean;
  quotation?: Schema.Types.ObjectId;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<IProject>(
  {
    projectId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    client: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    type: { type: String, enum: PROJECT_TYPES, default: 'Website Development', index: true },
    description: String,
    requirements: String,
    scope: String,
    startDate: Date,
    expectedDeadline: { type: Date, index: true },
    completedDate: Date,
    budget: { type: Number, default: 0 },
    amountPaid: { type: Number, default: 0 },
    pendingAmount: { type: Number, default: 0 },
    status: { type: String, enum: PROJECT_STATUSES, default: 'Inquiry', index: true },
    progress: { type: Number, min: 0, max: 100, default: 0 },
    priority: { type: String, enum: PROJECT_PRIORITIES, default: 'Medium', index: true },
    assignedTeam: [{ type: Schema.Types.ObjectId, ref: 'AdminUser' }],
    manager: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    technologies: { type: [String], default: [] },
    internalNotes: String,
    clientVisibleNotes: String,
    portalAccess: { type: Schema.Types.ObjectId, ref: 'PortalAccess' },
    archived: { type: Boolean, default: false, index: true },
    quotation: { type: Schema.Types.ObjectId, ref: 'Quotation' },
  },
  schemaOptions,
);

projectSchema.plugin(basePlugin);
projectSchema.index({ name: 'text', description: 'text' });

export const Project: Model<IProject> = model<IProject>('Project', projectSchema);
