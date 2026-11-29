import { Schema, model, type Document, type Model } from 'mongoose';
import { SHEET_NAMES } from '@teamrefine/shared';

export interface ISyncLog extends Document {
  sheet: string;
  recordId?: string;
  operation: 'upsert' | 'resync' | 'create-sheet' | 'error';
  status: 'success' | 'failed' | 'skipped';
  records?: number;
  error?: string;
  durationMs?: number;
  triggeredBy?: string;
  createdAt: Date;
}

const syncLogSchema = new Schema<ISyncLog>(
  {
    sheet: { type: String, enum: SHEET_NAMES, required: true, index: true },
    recordId: { type: String, index: true },
    operation: { type: String, enum: ['upsert', 'resync', 'create-sheet', 'error'], default: 'upsert' },
    status: { type: String, enum: ['success', 'failed', 'skipped'], default: 'success', index: true },
    records: Number,
    error: String,
    durationMs: Number,
    triggeredBy: String,
  },
  { timestamps: true },
);

export const SyncLog: Model<ISyncLog> = model<ISyncLog>('SyncLog', syncLogSchema);
