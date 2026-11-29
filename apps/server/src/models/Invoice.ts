import { Schema, model, type Document, type Model } from 'mongoose';
import { INVOICE_STATUSES, type InvoiceStatus } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IInvoiceLineItem {
  description: string;
  quantity: number;
  rate: number;
  amount: number;
}

export interface IInvoiceTotals {
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  balance: number;
}

export interface IInvoice extends Document {
  code: string;
  client: Schema.Types.ObjectId;
  project?: Schema.Types.ObjectId;
  quotation?: Schema.Types.ObjectId;
  issueDate: Date;
  dueDate: Date;
  status: InvoiceStatus;
  lineItems: IInvoiceLineItem[];
  taxRate: number;
  totals: IInvoiceTotals;
  notes?: string;
  sentAt?: Date;
  paidAt?: Date;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const invoiceSchema = new Schema<IInvoice>(
  {
    code: { type: String, required: true },
    client: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', index: true },
    quotation: { type: Schema.Types.ObjectId, ref: 'Quotation' },
    issueDate: { type: Date, default: Date.now, index: true },
    dueDate: { type: Date, required: true, index: true },
    status: { type: String, enum: INVOICE_STATUSES, default: 'Draft' },
    lineItems: [
      {
        description: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        rate: { type: Number, required: true, min: 0 },
        amount: { type: Number, required: true, min: 0 },
      },
    ],
    taxRate: { type: Number, default: 0, min: 0, max: 100 },
    totals: {
      subtotal: { type: Number, default: 0 },
      taxRate: { type: Number, default: 0 },
      taxAmount: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
      amountPaid: { type: Number, default: 0 },
      balance: { type: Number, default: 0 },
    },
    notes: String,
    sentAt: Date,
    paidAt: Date,
  },
  schemaOptions,
);

invoiceSchema.plugin(basePlugin);
invoiceSchema.index({ client: 1, status: 1 });
invoiceSchema.index({ dueDate: 1, status: 1 });
invoiceSchema.index({ code: 1 }, { unique: true });

export const Invoice: Model<IInvoice> = model<IInvoice>('Invoice', invoiceSchema);
