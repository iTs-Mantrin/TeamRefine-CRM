import { Schema, model, type Document as MongooseDocument, type Model } from 'mongoose';
import { VISIBILITY } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IDocument extends MongooseDocument {
  documentId: string;
  name: string;
  originalName: string;
  mimeType: string;
  size: number;
  path?: string;
  externalUrl?: string;
  category: string;
  client?: Schema.Types.ObjectId;
  project?: Schema.Types.ObjectId;
  visibility: string;
  uploadedBy?: Schema.Types.ObjectId;
  downloads: number;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<IDocument>(
  {
    documentId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, default: 0 },
    path: String,
    externalUrl: String,
    category: { type: String, default: 'Other' },
    client: { type: Schema.Types.ObjectId, ref: 'Client', index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', index: true },
    visibility: { type: String, enum: VISIBILITY, default: 'Internal', index: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    downloads: { type: Number, default: 0 },
  },
  schemaOptions,
);

documentSchema.plugin(basePlugin);
documentSchema.index({ project: 1, visibility: 1 });

export const Document: Model<IDocument> = model<IDocument>('Document', documentSchema);
