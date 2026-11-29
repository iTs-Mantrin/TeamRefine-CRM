import { Schema, model, type Document, type Model } from 'mongoose';
import { DEFAULT_SETTINGS } from '@teamrefine/shared';

export interface ISetting extends Document {
  key: string;
  companyName: string;
  notificationEmail?: string;
  logoUrl?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  website?: string;
  address?: string;
  googleSpreadsheetId?: string;
  currency: string;
  currencySymbol: string;
  timezone: string;
  idPrefixes: Record<string, string>;
  notificationSettings: Record<string, boolean>;
  portalSettings: Record<string, boolean | number>;
  theme: { mode: string; accent: string };
  workspace: Record<string, unknown>;
  subscription: Record<string, unknown>;
  featureFlags: Record<string, boolean>;
  limits: Record<string, number>;
  integrationSettings: Record<string, unknown>;
  updatedAt: Date;
}

const settingSchema = new Schema<ISetting>(
  {
    key: { type: String, required: true, unique: true, default: 'main' },
    companyName: { type: String, default: DEFAULT_SETTINGS.companyName },
    notificationEmail: { type: String, default: DEFAULT_SETTINGS.notificationEmail },
    logoUrl: String,
    email: String,
    phone: String,
    whatsapp: String,
    website: String,
    address: String,
    googleSpreadsheetId: String,
    currency: { type: String, default: DEFAULT_SETTINGS.currency },
    currencySymbol: { type: String, default: DEFAULT_SETTINGS.currencySymbol },
    timezone: { type: String, default: DEFAULT_SETTINGS.timezone },
    idPrefixes: { type: Schema.Types.Mixed, default: DEFAULT_SETTINGS.idPrefixes },
    notificationSettings: { type: Schema.Types.Mixed, default: DEFAULT_SETTINGS.notificationSettings },
    portalSettings: { type: Schema.Types.Mixed, default: DEFAULT_SETTINGS.portalSettings },
    theme: { type: Schema.Types.Mixed, default: DEFAULT_SETTINGS.theme },
    workspace: { type: Schema.Types.Mixed, default: DEFAULT_SETTINGS.workspace },
    subscription: { type: Schema.Types.Mixed, default: DEFAULT_SETTINGS.subscription },
    featureFlags: { type: Schema.Types.Mixed, default: DEFAULT_SETTINGS.featureFlags },
    limits: { type: Schema.Types.Mixed, default: DEFAULT_SETTINGS.limits },
    integrationSettings: { type: Schema.Types.Mixed, default: DEFAULT_SETTINGS.integrationSettings },
  },
  { timestamps: true, toJSON: { virtuals: true } },
);

export const Setting: Model<ISetting> = model<ISetting>('Setting', settingSchema);
