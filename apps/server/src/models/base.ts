import { Schema } from 'mongoose';
import { DEFAULT_WORKSPACE_ID } from '@teamrefine/shared';

export const schemaOptions = {
  timestamps: true,
  toJSON: {
    virtuals: true,
    transform: (_doc: unknown, ret: Record<string, unknown>) => {
      ret.id = String(ret._id);
      delete ret._id;
      delete ret.__v;
      return ret;
    },
  },
};

export function basePlugin(schema: Schema): void {
  schema.add({
    isDemo: { type: Boolean, default: false, index: true },
    workspaceId: { type: String, default: DEFAULT_WORKSPACE_ID, index: true },
    teamId: { type: String, index: true },
    sharedWith: [{ type: Schema.Types.ObjectId, ref: 'AdminUser', index: true }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    deletedAt: { type: Date, default: null },
  });
  schema.index({ workspaceId: 1, deletedAt: 1, createdAt: -1 });
  schema.index({ deletedAt: 1, createdAt: -1 });
}
