import { Schema, model, type Document, type Model } from 'mongoose';
import type { EnquiryType } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IEnquirySubmission extends Document {
  link: Schema.Types.ObjectId;
  lead: Schema.Types.ObjectId;
  enquiryType: EnquiryType;
  fullName: string;
  email: string;
  phone: string;
  company?: string;
  serviceType?: string;
  preferredDate?: Date;
  preferredTime?: string;
  message?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  ip?: string;
  userAgent?: string;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const enquirySubmissionSchema = new Schema<IEnquirySubmission>(
  {
    link: { type: Schema.Types.ObjectId, ref: 'EnquiryLink', required: true, index: true },
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
    enquiryType: { type: String, required: true, index: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    company: { type: String, trim: true },
    serviceType: String,
    preferredDate: Date,
    preferredTime: String,
    message: String,
    emailVerified: { type: Boolean, default: false },
    phoneVerified: { type: Boolean, default: false },
    ip: String,
    userAgent: String,
  },
  schemaOptions,
);

enquirySubmissionSchema.plugin(basePlugin);
enquirySubmissionSchema.index({ link: 1, createdAt: -1 });

export const EnquirySubmission: Model<IEnquirySubmission> = model<IEnquirySubmission>(
  'EnquirySubmission',
  enquirySubmissionSchema,
);
