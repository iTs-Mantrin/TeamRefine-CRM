import { Schema, model, type Document, type Model } from 'mongoose';
import type { OtpChannel } from '@teamrefine/shared';
import { schemaOptions } from './base';

export interface IEnquiryVerification extends Document {
  link: Schema.Types.ObjectId;
  channel: OtpChannel;
  contact: string;
  codeHash: string;
  verificationHash?: string;
  attempts: number;
  expiresAt: Date;
  verifiedAt?: Date;
  verificationExpiresAt?: Date;
  consumedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const enquiryVerificationSchema = new Schema<IEnquiryVerification>(
  {
    link: { type: Schema.Types.ObjectId, ref: 'EnquiryLink', required: true, index: true },
    channel: { type: String, enum: ['email', 'phone'], required: true },
    contact: { type: String, required: true },
    codeHash: { type: String, required: true, select: false },
    verificationHash: { type: String, select: false, index: { unique: true, sparse: true } },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    verifiedAt: Date,
    verificationExpiresAt: Date,
    consumedAt: Date,
  },
  schemaOptions,
);

enquiryVerificationSchema.index({ link: 1, channel: 1, contact: 1, createdAt: -1 });

export const EnquiryVerification: Model<IEnquiryVerification> = model<IEnquiryVerification>(
  'EnquiryVerification',
  enquiryVerificationSchema,
);
