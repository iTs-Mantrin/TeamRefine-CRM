import { Schema, model, type Document, type Model } from 'mongoose';
import { VISIBILITY } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IProjectUpdate extends Document {
  updateId: string;
  project: Schema.Types.ObjectId;
  title: string;
  description: string;
  date: Date;
  author?: Schema.Types.ObjectId;
  visibility: string;
  attachments: Schema.Types.ObjectId[];
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const projectUpdateSchema = new Schema<IProjectUpdate>(
  {
    updateId: { type: String, required: true, unique: true, index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    date: { type: Date, default: Date.now, index: true },
    author: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    visibility: { type: String, enum: VISIBILITY, default: 'Client Visible', index: true },
    attachments: [{ type: Schema.Types.ObjectId, ref: 'Document' }],
  },
  schemaOptions,
);

projectUpdateSchema.plugin(basePlugin);
projectUpdateSchema.index({ project: 1, date: -1 });

export const ProjectUpdate: Model<IProjectUpdate> = model<IProjectUpdate>('ProjectUpdate', projectUpdateSchema);
