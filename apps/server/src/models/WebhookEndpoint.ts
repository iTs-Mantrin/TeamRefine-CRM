import { Schema, model, type Document, type Model } from 'mongoose';
import { basePlugin, schemaOptions } from './base';

export interface IWebhookEndpoint extends Document {
  name: string;
  url: string;
  events: string[];
  secretEncrypted: string;
  isActive: boolean;
  lastDeliveryAt?: Date;
  lastStatus?: 'success' | 'failed';
  failureCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const webhookEndpointSchema = new Schema<IWebhookEndpoint>({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  url: { type: String, required: true, trim: true, maxlength: 2048 },
  events: { type: [String], required: true, default: [] },
  secretEncrypted: { type: String, required: true, select: false },
  isActive: { type: Boolean, default: true, index: true },
  lastDeliveryAt: Date,
  lastStatus: { type: String, enum: ['success', 'failed'] },
  failureCount: { type: Number, default: 0 },
}, schemaOptions);

webhookEndpointSchema.plugin(basePlugin);
webhookEndpointSchema.index({ isActive: 1, events: 1 });

export const WebhookEndpoint: Model<IWebhookEndpoint> = model<IWebhookEndpoint>('WebhookEndpoint', webhookEndpointSchema);
