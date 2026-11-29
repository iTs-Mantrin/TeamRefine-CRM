import { Schema, model, type Document, type Model } from 'mongoose';
import { basePlugin, schemaOptions } from './base';

export interface IIntegrationApiKey extends Document {
  name: string;
  keyPrefix: string;
  keyHash: string;
  permissions: string[];
  lastUsedAt?: Date;
  expiresAt?: Date;
  revokedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const integrationApiKeySchema = new Schema<IIntegrationApiKey>({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  keyPrefix: { type: String, required: true, index: true },
  keyHash: { type: String, required: true, unique: true, select: false },
  permissions: { type: [String], required: true, default: [] },
  lastUsedAt: Date,
  expiresAt: { type: Date, index: true },
  revokedAt: { type: Date, index: true },
}, schemaOptions);

integrationApiKeySchema.plugin(basePlugin);
integrationApiKeySchema.index({ revokedAt: 1, expiresAt: 1 });

export const IntegrationApiKey: Model<IIntegrationApiKey> = model<IIntegrationApiKey>('IntegrationApiKey', integrationApiKeySchema);
