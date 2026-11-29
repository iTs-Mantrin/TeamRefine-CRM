import { Schema, model, type Document, type Model } from 'mongoose';
import { AUTOMATION_ACTIONS, AUTOMATION_TRIGGERS, type AutomationAction, type AutomationTrigger } from '@teamrefine/shared';
import { basePlugin, schemaOptions } from './base';

export interface IAutomationRuleAction {
  type: AutomationAction;
  value?: string;
}

export interface IAutomationRule extends Document {
  ruleId: string;
  name: string;
  description?: string;
  trigger: AutomationTrigger;
  conditions: Record<string, unknown>;
  actions: IAutomationRuleAction[];
  isActive: boolean;
  priority: number;
  lastRunAt?: Date;
  runCount: number;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const automationRuleSchema = new Schema<IAutomationRule>(
  {
    ruleId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    description: String,
    trigger: { type: String, enum: AUTOMATION_TRIGGERS, required: true, index: true },
    conditions: { type: Schema.Types.Mixed, default: {} },
    actions: [
      {
        type: { type: String, enum: AUTOMATION_ACTIONS, required: true },
        value: String,
      },
    ],
    isActive: { type: Boolean, default: true, index: true },
    priority: { type: Number, default: 0, index: true },
    lastRunAt: Date,
    runCount: { type: Number, default: 0 },
  },
  schemaOptions,
);

automationRuleSchema.plugin(basePlugin);
automationRuleSchema.index({ trigger: 1, isActive: 1 });
automationRuleSchema.index({ priority: -1 });

export const AutomationRule: Model<IAutomationRule> = model<IAutomationRule>('AutomationRule', automationRuleSchema);
