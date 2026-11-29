import { Schema, model, type Document, type Model } from 'mongoose';
import { CLIENT_STATUSES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IClientStats {
  totalProjects: number;
  totalContractValue: number;
  totalPaid: number;
  pendingAmount: number;
}

export interface IClient extends Document {
  clientId: string;
  name: string;
  company?: string;
  email: string;
  phone?: string;
  whatsapp?: string;
  gstin?: string;
  address?: string;
  city?: string;
  country?: string;
  postalCode?: string;
  website?: string;
  businessCategory?: string;
  source?: string;
  notes?: string;
  onboardedAt: Date;
  status: string;
  sourceLead?: Schema.Types.ObjectId;
  stats: IClientStats;
  tags: string[];
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const clientSchema = new Schema<IClient>(
  {
    clientId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    company: String,
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: String,
    whatsapp: String,
    gstin: String,
    address: String,
    city: String,
    country: String,
    postalCode: String,
    website: String,
    businessCategory: String,
    source: String,
    notes: String,
    onboardedAt: { type: Date, default: Date.now },
    status: { type: String, enum: CLIENT_STATUSES, default: 'Active', index: true },
    sourceLead: { type: Schema.Types.ObjectId, ref: 'Lead' },
    stats: {
      totalProjects: { type: Number, default: 0 },
      totalContractValue: { type: Number, default: 0 },
      totalPaid: { type: Number, default: 0 },
      pendingAmount: { type: Number, default: 0 },
    },
    tags: { type: [String], default: [] },
  },
  schemaOptions,
);

clientSchema.plugin(basePlugin);
clientSchema.index({ name: 'text', company: 'text', email: 'text' });

export const Client: Model<IClient> = model<IClient>('Client', clientSchema);
