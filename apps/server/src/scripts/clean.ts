import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db';
import { logger } from '../config/logger';
import {
  Activity, Client, Document, FollowUp, Lead, Milestone, Notification,
  Payment, PortalAccess, PortalInteraction, Project, ProjectUpdate, Quotation, Task,
  IntegrationApiKey, WebhookEndpoint, WebhookDelivery, AuditLog, SyncLog,
  TimeLog, ChangeRequest, Invoice, Expense, AutomationRule,
} from '../models';

async function clean() {
  await connectDB();

  const fullWipe = process.argv.includes('--all');

  const transactionalModels: mongoose.Model<any>[] = [
    Activity, Client, Document, FollowUp, Lead, Milestone, Notification, Payment,
    PortalAccess, PortalInteraction, Project, ProjectUpdate, Quotation, Task,
    IntegrationApiKey, WebhookEndpoint, WebhookDelivery, AuditLog, SyncLog,
    TimeLog, ChangeRequest, Invoice, Expense, AutomationRule,
  ];

  let removed = 0;
  if (fullWipe) {
    for (const Model of transactionalModels) {
      const result = await Model.deleteMany({});
      removed += result.deletedCount ?? 0;
    }
    logger.info(`Full wipe: removed ${removed} records across ${transactionalModels.length} collections (admin users and settings preserved)`);
  } else {
    const allModels: mongoose.Model<any>[] = [
      ...transactionalModels,
    ];
    for (const Model of allModels) {
      const result = await Model.deleteMany({
        $or: [
          { isDemo: true },
          { name: /^SMOKE-/ },
          { fullName: /^SMOKE-/ },
          { companyName: /^SMOKE-/ },
          { title: /^SMOKE-/ },
          { subject: /^SMOKE-/ },
          { message: /SMOKE-/ },
        ],
      });
      removed += result.deletedCount ?? 0;
    }
    logger.info(`Removed ${removed} demo/smoke records`);
  }

  await disconnectDB();
}

clean().catch((error) => {
  logger.error('Cleanup failed', { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
