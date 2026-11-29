import { Schema, model, type Document, type Model } from 'mongoose';
import { PAYMENT_METHODS, PAYMENT_STATUSES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IPayment extends Document {
  paymentId: string;
  client: Schema.Types.ObjectId;
  project?: Schema.Types.ObjectId;
  quotation?: Schema.Types.ObjectId;
  amount: number;
  date: Date;
  dueDate?: Date;
  method: string;
  transactionRef?: string;
  notes?: string;
  status: string;
  recordedBy?: Schema.Types.ObjectId;
  receiptPath?: string;
  confirmed: boolean;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    paymentId: { type: String, required: true, unique: true, index: true },
    client: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', index: true },
    quotation: { type: Schema.Types.ObjectId, ref: 'Quotation' },
    amount: { type: Number, required: true, min: 1 },
    date: { type: Date, default: Date.now, index: true },
    dueDate: Date,
    method: { type: String, enum: PAYMENT_METHODS, default: 'Bank Transfer' },
    transactionRef: String,
    notes: String,
    status: { type: String, enum: PAYMENT_STATUSES, default: 'Pending', index: true },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    receiptPath: String,
    confirmed: { type: Boolean, default: false },
  },
  schemaOptions,
);

paymentSchema.plugin(basePlugin);

export const Payment: Model<IPayment> = model<IPayment>('Payment', paymentSchema);
