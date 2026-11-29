import { Schema, model, type Document, type Model } from 'mongoose';
import { QUOTATION_STATUSES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IQuotationItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface IQuotation extends Document {
  quotationId: string;
  title?: string;
  client: Schema.Types.ObjectId;
  lead?: Schema.Types.ObjectId;
  project?: Schema.Types.ObjectId;
  date: Date;
  expiryDate: Date;
  items: IQuotationItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  terms?: string;
  status: string;
  acceptedAt?: Date;
  pdfPath?: string;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const quotationSchema = new Schema<IQuotation>(
  {
    quotationId: { type: String, required: true, unique: true, index: true },
    title: String,
    client: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    lead: { type: Schema.Types.ObjectId, ref: 'Lead' },
    project: { type: Schema.Types.ObjectId, ref: 'Project' },
    date: { type: Date, default: Date.now },
    expiryDate: { type: Date, required: true },
    items: [
      {
        description: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        unitPrice: { type: Number, required: true, min: 0 },
        amount: { type: Number, required: true, min: 0 },
      },
    ],
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    tax: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    terms: String,
    status: { type: String, enum: QUOTATION_STATUSES, default: 'Draft', index: true },
    acceptedAt: Date,
    pdfPath: String,
  },
  schemaOptions,
);

quotationSchema.plugin(basePlugin);

export const Quotation: Model<IQuotation> = model<IQuotation>('Quotation', quotationSchema);
