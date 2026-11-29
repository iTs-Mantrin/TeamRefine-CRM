import { Schema, model, type Document, type Model } from 'mongoose';
import { DEFAULT_WORKSPACE_ID } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IRole extends Document {
  roleId: string;
  name: string;
  description: string;
  responsibilities?: string;
  category: string;
  permissions: string[];
  dataScopes: Record<string, string>;
  isSystem: boolean;
  protected: boolean;
  isActive: boolean;
  workspaceId: string;
  createdBy?: Schema.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const roleSchema = new Schema<IRole>(
  {
    roleId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    description: { type: String, default: '' },
    responsibilities: { type: String, default: '' },
    category: { type: String, default: 'Custom', index: true },
    permissions: { type: [String], default: [] },
    dataScopes: { type: Schema.Types.Mixed, default: {} },
    isSystem: { type: Boolean, default: false, index: true },
    protected: { type: Boolean, default: false, index: true },
    isActive: { type: Boolean, default: true, index: true },
    workspaceId: { type: String, default: DEFAULT_WORKSPACE_ID, index: true },
  },
  schemaOptions,
);

roleSchema.plugin(basePlugin);
roleSchema.index({ workspaceId: 1, name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });

export const Role: Model<IRole> = model<IRole>('Role', roleSchema);
