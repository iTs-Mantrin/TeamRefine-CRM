import { Schema, model, type Document, type Model } from 'mongoose';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  type ExpenseCategory,
  type ExpenseStatus,
} from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IExpense extends Document {
  code: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  date: Date;
  project?: Schema.Types.ObjectId;
  vendor?: string;
  paymentMethod?: string;
  status: ExpenseStatus;
  billable: boolean;
  receiptPath?: string;
  notes?: string;
  approvedBy?: Schema.Types.ObjectId;
  approvedAt?: Date;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<IExpense>(
  {
    code: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, default: Date.now, index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', index: true },
    vendor: String,
    paymentMethod: String,
    status: { type: String, enum: EXPENSE_STATUSES, default: 'Pending' },
    billable: { type: Boolean, default: false },
    receiptPath: String,
    notes: String,
    approvedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    approvedAt: Date,
  },
  schemaOptions,
);

expenseSchema.plugin(basePlugin);
expenseSchema.index({ project: 1, date: -1 });
expenseSchema.index({ category: 1, date: -1 });
expenseSchema.index({ status: 1, date: -1 });
expenseSchema.index({ code: 1 }, { unique: true });

export const Expense: Model<IExpense> = model<IExpense>('Expense', expenseSchema);
