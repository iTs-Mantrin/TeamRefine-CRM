import { Schema, model, type Document, type Model } from 'mongoose';
import { DEFAULT_WORKSPACE_ID } from '@teamrefine/shared';
import { schemaOptions } from './base';

export interface IWebhookDelivery extends Document {
  endpoint?: Schema.Types.ObjectId;
  workspaceId: string;
  direction: 'outbound' | 'inbound';
  event: string;
  status: 'success' | 'failed' | 'received';
  requestUrl?: string;
  payload: Record<string, unknown>;
  responseStatus?: number;
  responseBody?: string;
  error?: string;
  durationMs?: number;
  attempt: number;
  createdAt: Date;
}

const webhookDeliverySchema = new Schema<IWebhookDelivery>({
  endpoint: { type: Schema.Types.ObjectId, ref: 'WebhookEndpoint', index: true },
  workspaceId: { type: String, default: DEFAULT_WORKSPACE_ID, index: true },
  direction: { type: String, enum: ['outbound', 'inbound'], required: true, index: true },
  event: { type: String, required: true, index: true },
  status: { type: String, enum: ['success', 'failed', 'received'], required: true, index: true },
  requestUrl: String,
  payload: { type: Schema.Types.Mixed, default: {} },
  responseStatus: Number,
  responseBody: String,
  error: String,
  durationMs: Number,
  attempt: { type: Number, default: 1 },
}, schemaOptions);

webhookDeliverySchema.index({ direction: 1, createdAt: -1 });
webhookDeliverySchema.index({ workspaceId: 1, createdAt: -1 });

export const WebhookDelivery: Model<IWebhookDelivery> = model<IWebhookDelivery>('WebhookDelivery', webhookDeliverySchema);
