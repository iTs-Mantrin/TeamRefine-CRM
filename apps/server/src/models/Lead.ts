import { Schema, model, type Document, type Model } from 'mongoose';
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface ILead extends Document {
  leadId: string;
  fullName: string;
  company?: string;
  email: string;
  phone?: string;
  whatsapp?: string;
  linkedin?: string;
  website?: string;
  location?: string;
  businessType?: string;
  interestedService?: string;
  description?: string;
  budgetRange?: string;
  source: string;
  priority: string;
  status: string;
  statusHistory?: {
    status: string;
    changedAt: Date;
    changedBy?: Schema.Types.ObjectId;
  }[];
  assignedTo?: Schema.Types.ObjectId;
  lastContactDate?: Date;
  nextFollowUpDate?: Date;
  notes?: string;
  tags: string[];
  convertedToClient?: Schema.Types.ObjectId;
  convertedAt?: Date;
  lostReason?: string;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const leadSchema = new Schema<ILead>(
  {
    leadId: { type: String, required: true, unique: true, index: true },
    fullName: { type: String, required: true, trim: true },
    company: { type: String, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: String,
    whatsapp: String,
    linkedin: String,
    website: String,
    location: String,
    businessType: String,
    interestedService: String,
    description: String,
    budgetRange: String,
    source: { type: String, enum: LEAD_SOURCES, default: 'Other', index: true },
    priority: { type: String, enum: LEAD_PRIORITIES, default: 'Medium', index: true },
    status: { type: String, enum: LEAD_STATUSES, default: 'New', index: true },
    statusHistory: {
      type: [{
        status: { type: String, enum: LEAD_STATUSES, required: true },
        changedAt: { type: Date, default: Date.now },
        changedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
      }],
      default: [],
      _id: false,
    },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'AdminUser', index: true },
    lastContactDate: Date,
    nextFollowUpDate: { type: Date, index: true },
    notes: String,
    tags: { type: [String], default: [] },
    convertedToClient: { type: Schema.Types.ObjectId, ref: 'Client' },
    convertedAt: Date,
    lostReason: String,
  },
  schemaOptions,
);

leadSchema.plugin(basePlugin);
leadSchema.index({ fullName: 'text', company: 'text', email: 'text' });
leadSchema.index({ createdBy: 1, deletedAt: 1, createdAt: -1 });

export const Lead: Model<ILead> = model<ILead>('Lead', leadSchema);
