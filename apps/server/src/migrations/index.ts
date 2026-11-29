import mongoose from 'mongoose';
import { DEFAULT_WORKSPACE_ID } from '@teamrefine/shared';
import '../models/AdminUser';
import '../models/Role';
import '../models/Lead';
import '../models/Client';
import '../models/Project';
import '../models/Task';
import '../models/Milestone';
import '../models/FollowUp';
import '../models/Quotation';
import '../models/Payment';
import '../models/Activity';
import '../models/ProjectUpdate';
import '../models/Document';
import '../models/Notification';
import { PORTAL_SECTIONS } from '../models/PortalAccess';
import '../models/PortalInteraction';
import '../models/IntegrationApiKey';
import '../models/WebhookEndpoint';
import '../models/WebhookDelivery';
import '../models/AutomationRule';
import '../models/EnquiryLink';
import '../models/EnquirySubmission';
import '../models/Expense';
import '../models/Invoice';
import '../models/ChangeRequest';
import '../models/TimeLog';
import '../models/AuditLog';

export interface Migration {
  id: string;
  name: string;
  up: () => Promise<void>;
  down: () => Promise<void>;
}

interface IndexSpec {
  model: string;
  name: string;
  fields: Record<string, 1 | -1>;
}

const INITIAL_INDEXES: IndexSpec[] = [
  { model: 'Lead', name: 'mig_lead_status_createdAt', fields: { status: 1, createdAt: -1 } },
  { model: 'Lead', name: 'mig_lead_assignedTo_status', fields: { assignedTo: 1, status: 1 } },
  { model: 'Client', name: 'mig_client_status_createdAt', fields: { status: 1, createdAt: -1 } },
  { model: 'Project', name: 'mig_project_client_status', fields: { client: 1, status: 1 } },
  { model: 'Project', name: 'mig_project_archived_deadline', fields: { archived: 1, expectedDeadline: 1 } },
  { model: 'Task', name: 'mig_task_project_status', fields: { project: 1, status: 1 } },
  { model: 'Task', name: 'mig_task_dueDate_status', fields: { dueDate: 1, status: 1 } },
  { model: 'Payment', name: 'mig_payment_client_date', fields: { client: 1, date: -1 } },
  { model: 'Payment', name: 'mig_payment_status_date', fields: { status: 1, date: -1 } },
  { model: 'Invoice', name: 'mig_invoice_client_dueDate', fields: { client: 1, dueDate: 1 } },
  { model: 'Invoice', name: 'mig_invoice_status_dueDate', fields: { status: 1, dueDate: 1 } },
  { model: 'TimeLog', name: 'mig_timelog_task_date', fields: { task: 1, date: -1 } },
  { model: 'TimeLog', name: 'mig_timelog_billable_date', fields: { billable: 1, date: -1 } },
];

const TENANT_MODEL_NAMES = [
  'AdminUser', 'Role', 'Lead', 'Client', 'Project', 'Task', 'Milestone', 'FollowUp',
  'Quotation', 'Payment', 'Activity', 'ProjectUpdate', 'Document', 'Notification',
  'PortalAccess', 'PortalInteraction', 'IntegrationApiKey', 'WebhookEndpoint',
  'WebhookDelivery', 'AutomationRule', 'EnquiryLink', 'EnquirySubmission', 'Expense',
  'Invoice', 'ChangeRequest', 'TimeLog', 'AuditLog',
];

function getModel(name: string) {
  try {
    return mongoose.model(name);
  } catch {
    return null;
  }
}

async function dropIndex(spec: IndexSpec): Promise<void> {
  const model = getModel(spec.model);
  if (!model) return;
  try {
    await model.collection.dropIndex(spec.name);
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== 26 && code !== 27) throw error;
  }
}

export const migrations: Migration[] = [
  {
    id: '001-initial-indexes',
    name: 'Create baseline indexes for core collections',
    up: async () => {
      for (const spec of INITIAL_INDEXES) {
        const model = getModel(spec.model);
        if (!model) {
          console.log(`[migrate] skipping ${spec.name}: model ${spec.model} is not registered`);
          continue;
        }
        await model.collection.createIndex(spec.fields, { name: spec.name, background: true });
        console.log(`[migrate] created ${spec.name} on ${spec.model}`);
      }
    },
    down: async () => {
      for (const spec of [...INITIAL_INDEXES].reverse()) {
        await dropIndex(spec);
        console.log(`[migrate] dropped ${spec.name}`);
      }
    },
  },
  {
    id: '002-backfill-workspace-ids',
    name: 'Backfill missing workspaceId on tenant-owned collections',
    up: async () => {
      const legacy = { $or: [{ workspaceId: null }, { workspaceId: { $exists: false } }] };
      for (const name of TENANT_MODEL_NAMES) {
        const model = getModel(name);
        if (!model) {
          console.log(`[migrate] skipping workspace backfill: model ${name} is not registered`);
          continue;
        }
        const result = await model.updateMany(legacy, { $set: { workspaceId: DEFAULT_WORKSPACE_ID } });
        if (result.matchedCount) console.log(`[migrate] backfilled ${result.modifiedCount} ${name} documents`);
      }
      const roleModel = getModel('Role');
      if (roleModel) {
        try {
          await roleModel.collection.dropIndex('name_1');
        } catch (error) {
          const code = (error as { code?: number }).code;
          if (code !== 26 && code !== 27) throw error;
        }
        await roleModel.collection.createIndex(
          { workspaceId: 1, name: 1 },
          { unique: true, partialFilterExpression: { deletedAt: null }, name: 'workspaceId_1_name_1' },
        );
      }
    },
    down: async () => {},
  },
  {
    id: '003-portal-sections',
    name: 'Grant legacy portal links the newly enforced sections',
    up: async () => {
      const model = getModel('PortalAccess');
      if (!model) return;
      for (const section of PORTAL_SECTIONS) {
        await model.updateMany(
          { allowedSections: { $exists: true, $ne: section } },
          { $addToSet: { allowedSections: section } },
        );
      }
    },
    down: async () => {
      const model = getModel('PortalAccess');
      if (!model) return;
      for (const section of ['projects', 'notifications', 'interactions', 'team']) {
        await model.updateMany({}, { $pull: { allowedSections: section } });
      }
    },
  },
];
