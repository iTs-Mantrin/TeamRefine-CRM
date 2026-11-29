import mongoose, { Schema, model, type Document, type Model } from 'mongoose';
import { DEFAULT_NOTIFICATION_PREFERENCES, DEFAULT_WORKSPACE_ID, ROLES } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IAdminUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: string;
  permissions: string[];
  dataScopes: Record<string, string>;
  workspaceId: string;
  teamIds: string[];
  title?: string;
  phone?: string;
  avatar?: string;
  isActive: boolean;
  lastLoginAt?: Date;
  lastLoginIp?: string;
  failedLoginAttempts: number;
  lockedUntil?: Date;
  passwordResetTokenHash?: string;
  passwordResetExpires?: Date;
  mfaSecret?: string;
  mfaEnabled: boolean;
  mfaPendingSecret?: string;
  sessionVersion: number;
  notificationPreferences?: Record<string, {
    inApp?: 'all' | 'important' | 'off';
    email?: 'all' | 'important' | 'off';
    frequency?: 'instant' | 'daily' | 'weekly' | 'off';
  }>;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const adminUserSchema = new Schema<IAdminUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      default: 'Team Member',
      required: true,
      validate: {
        validator: async (value: string) => {
          if ((ROLES as readonly string[]).includes(value)) return true;
          const RoleModel = mongoose.models.Role;
          if (!RoleModel) return false;
          return Boolean(await RoleModel.exists({ name: value, isActive: true, deletedAt: null }));
        },
        message: 'Role is not recognized',
      },
    },
    permissions: { type: [String], default: [] },
    dataScopes: { type: Schema.Types.Mixed, default: {} },
    workspaceId: { type: String, default: DEFAULT_WORKSPACE_ID, index: true },
    teamIds: { type: [String], default: [] },
    title: String,
    phone: String,
    avatar: String,
    isActive: { type: Boolean, default: true },
    lastLoginAt: Date,
    lastLoginIp: String,
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: Date,
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    mfaSecret: { type: String, select: false },
    mfaEnabled: { type: Boolean, default: false },
    mfaPendingSecret: { type: String, select: false },
    sessionVersion: { type: Number, default: 0 },
    notificationPreferences: { type: Schema.Types.Mixed, default: DEFAULT_NOTIFICATION_PREFERENCES },
  },
  schemaOptions,
);

adminUserSchema.plugin(basePlugin);

export const AdminUser: Model<IAdminUser> = model<IAdminUser>('AdminUser', adminUserSchema);
