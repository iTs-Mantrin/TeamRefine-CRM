import crypto from 'crypto';
import { Schema, model, type Document, type Model } from 'mongoose';
import { ENQUIRY_TYPES } from '@teamrefine/shared';
import { env } from '../config/env';
import { basePlugin, schemaOptions } from './base';

export interface IEnquiryLink extends Document {
  tokenHash: string;
  label?: string;
  description?: string;
  enquiryType?: string;
  enquiryTypes: string[];
  isActive: boolean;
  expiresAt?: Date;
  revokedAt?: Date;
  lastAccessedAt?: Date;
  submissionCount: number;
  createdBy?: Schema.Types.ObjectId;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const enquiryLinkSchema = new Schema<IEnquiryLink>(
  {
    tokenHash: { type: String, required: true, unique: true, index: true },
    label: { type: String, trim: true },
    description: { type: String, trim: true },
    enquiryType: { type: String, enum: ENQUIRY_TYPES, index: true },
    enquiryTypes: { type: [String], enum: ENQUIRY_TYPES, default: [] },
    isActive: { type: Boolean, default: true, index: true },
    expiresAt: { type: Date, index: true },
    revokedAt: Date,
    lastAccessedAt: Date,
    submissionCount: { type: Number, default: 0 },
  },
  schemaOptions,
);

enquiryLinkSchema.plugin(basePlugin);

export function generateEnquiryToken(): string {
  return crypto.randomBytes(env.PORTAL_TOKEN_BYTES).toString('base64url');
}

export function hashEnquiryToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export const EnquiryLink: Model<IEnquiryLink> = model<IEnquiryLink>('EnquiryLink', enquiryLinkSchema);
