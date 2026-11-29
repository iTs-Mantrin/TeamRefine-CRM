import { DEFAULT_SETTINGS } from '@teamrefine/shared';
import { isValidObjectId, type Model } from 'mongoose';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { AdminUser } from '../models/AdminUser';
import { ChangeRequest, Client, FollowUp, Lead, Notification, Project, Setting, Task, TimeLog } from '../models';
import { sendEmailWithRetry } from './notification-delivery';
import { buildDedupeKey, classifyNotification, type NotificationCategory, type NotificationPriority } from './notification-events';
import { allowsChannel } from './notification-preferences';
import { renderNotificationEmail, resolveNotificationDetails } from './notification-templates';

export interface NotifyInput {
  type: string;
  title: string;
  message: string;
  entity?: string;
  entityId?: string;
  link?: string;
  audience?: 'admin' | 'client';
  portalAccessId?: string;
  clientId?: string;
  recipientId?: string;
  recipientIds?: string[];
  settingKey?: string;
  category?: string;
  priority?: string;
}

const OWNER_MODELS: Record<string, Model<unknown>> = {
  Task: Task as unknown as Model<unknown>,
  Lead: Lead as unknown as Model<unknown>,
  Project: Project as unknown as Model<unknown>,
  TimeLog: TimeLog as unknown as Model<unknown>,
  ChangeRequest: ChangeRequest as unknown as Model<unknown>,
  FollowUp: FollowUp as unknown as Model<unknown>,
};

const OWNER_FIELDS = 'assignedTo assignedTeam manager user requestedBy recordedBy';

function inferredSettingKey(input: NotifyInput): string | undefined {
  if (input.settingKey) return input.settingKey;
  const text = `${input.type} ${input.title} ${input.message}`.toLowerCase();
  if (text.includes('change request')) return 'changeRequestCreated';
  if (text.includes('time log') || text.includes('timesheet')) return 'timeLogSubmitted';
  if (text.includes('invoice')) return 'invoiceDue';
  if (text.includes('payment')) return 'paymentDue';
  if (text.includes('follow-up') || text.includes('followup')) return text.includes('overdue') ? 'followUpOverdue' : 'followUpDue';
  if (text.includes('task') && text.includes('overdue')) return 'taskOverdue';
  if (text.includes('project') && text.includes('deadline')) return 'projectDeadline';
  if (text.includes('lead')) return 'newLead';
  if (text.includes('message')) return 'clientMessage';
  return undefined;
}

async function resolveRecipientIds(input: NotifyInput): Promise<string[]> {
  const ids = new Set<string>(input.recipientIds ?? (input.recipientId ? [input.recipientId] : []));
  const superAdmins = await AdminUser.find({ isActive: true, role: 'Super Admin' }).select('_id').lean();
  for (const admin of superAdmins) ids.add(String(admin._id));

  const model = input.entity && input.entityId && isValidObjectId(input.entityId)
    ? OWNER_MODELS[input.entity]
    : undefined;
  if (model) {
    try {
      const doc = await model.findById(input.entityId).select(OWNER_FIELDS).lean().exec();
      if (doc) {
        const row = doc as Record<string, unknown>;
        for (const key of ['assignedTo', 'manager', 'user', 'requestedBy', 'recordedBy']) {
          if (row[key]) ids.add(String(row[key]));
        }
        const team = row.assignedTeam;
        if (Array.isArray(team)) {
          for (const member of team) ids.add(String(member));
        }
      }
    } catch (error) {
      logger.warn('Could not resolve notification recipients from entity', {
        entity: input.entity,
        entityId: input.entityId,
        error: String(error),
      });
    }
  }
  return [...ids].filter(Boolean);
}

export async function notify(input: NotifyInput): Promise<void> {
  try {
    const settings = await Setting.findOne({ key: 'main' }).lean();
    const classification = classifyNotification(input);
    const category: NotificationCategory = (input.category as NotificationCategory) ?? classification.category;
    const priority: NotificationPriority = (input.priority as NotificationPriority) ?? classification.priority;
    const settingKey = inferredSettingKey(input);
    if (settingKey && settings?.notificationSettings?.[settingKey] === false) return;

    const currencySymbol = settings?.currencySymbol || DEFAULT_SETTINGS.currencySymbol;
    const details = await resolveNotificationDetails(input.entity, input.entityId, currencySymbol);
    const email = renderNotificationEmail({
      type: input.type,
      title: input.title,
      message: input.message,
      companyName: settings?.companyName || DEFAULT_SETTINGS.companyName,
      accent: settings?.theme?.accent,
      logoUrl: settings?.logoUrl,
      link: input.link,
      appUrl: env.CLIENT_URL,
      details,
    });
    const subject = `[${input.type}] ${input.title}`;
    const audience = input.audience ?? 'admin';
    const createdNotifications: Array<{ _id: unknown }> = [];

    if (audience === 'admin') {
      const recipientIds = await resolveRecipientIds(input);
      const users = recipientIds.length
        ? await AdminUser.find({ _id: { $in: recipientIds }, isActive: true })
          .select('_id email notificationPreferences role')
          .lean()
        : [];

      for (const user of users) {
        if (!allowsChannel(user, category, 'inApp', priority, { requiredSecurity: category === 'Security' })) continue;

        const dedupeKey = buildDedupeKey(input, String(user._id), input.entity, input.entityId);
        const exists = await Notification.exists({ dedupeKey });
        if (exists) continue;

        let notification: { _id: unknown } | undefined;
        try {
          const created = await Notification.create({
            type: input.type,
            category,
            priority,
            title: input.title,
            message: input.message,
            audience: 'admin',
            recipient: user._id,
            entity: input.entity,
            entityId: input.entityId,
            link: input.link,
            dedupeKey,
          });
          notification = created as unknown as { _id: unknown };
          createdNotifications.push(notification);
        } catch (error) {
          if (String(error).includes('E11000')) continue;
          throw error;
        }

        const emailAllowed = settings?.notificationSettings?.emailNotifications !== false
          && Boolean(user.email)
          && allowsChannel(user, category, 'email', priority, { requiredSecurity: category === 'Security' });
        if (emailAllowed && notification) {
          const result = await sendEmailWithRetry({ to: user.email!, subject, text: email.text, html: email.html });
          await Notification.updateOne(
            { _id: notification._id },
            { $set: { emailSent: result.sent, emailSentAt: result.sent ? new Date() : undefined, emailError: result.error, emailAttempts: result.attempts } },
          );
        }
      }
    } else {
      const dedupeKey = buildDedupeKey(input, input.portalAccessId ?? 'client', input.entity, input.entityId);
      if (!(await Notification.exists({ dedupeKey }))) {
        try {
          const notification = await Notification.create({
            type: input.type,
            category,
            priority,
            title: input.title,
            message: input.message,
            audience: 'client',
            portalAccess: input.portalAccessId,
            entity: input.entity,
            entityId: input.entityId,
            link: input.link,
            dedupeKey,
          });
          createdNotifications.push(notification as unknown as { _id: unknown });
        } catch (error) {
          if (!String(error).includes('E11000')) throw error;
        }
      }

      if (input.clientId) {
        const client = await Client.findById(input.clientId).select('email').lean();
        if (client?.email) {
          const result = await sendEmailWithRetry({ to: client.email, subject, text: email.text, html: email.html });
          await Notification.updateMany(
            { dedupeKey },
            { $set: { emailSent: result.sent, emailSentAt: result.sent ? new Date() : undefined, emailError: result.error, emailAttempts: result.attempts } },
          );
        }
      }
    }

    const mainEmail = settings?.notificationEmail || DEFAULT_SETTINGS.notificationEmail;
    if (mainEmail) {
      const result = await sendEmailWithRetry({ to: mainEmail, subject, text: email.text, html: email.html });
      if (createdNotifications.length) {
        await Notification.updateMany(
          { _id: { $in: createdNotifications.map((item) => item._id) } },
          { $set: { emailSent: result.sent, emailSentAt: result.sent ? new Date() : undefined, emailError: result.error, emailAttempts: result.attempts } },
        );
      }
    }
  } catch (error) {
    logger.error('Failed to create notification', { error: String(error), title: input.title });
  }
}

export const notifyAdmins = (input: Omit<NotifyInput, 'audience'>) => notify({ ...input, audience: 'admin' });
export const notifyClient = (input: Omit<NotifyInput, 'audience'>) => notify({ ...input, audience: 'client' });
export const notificationService = { notify, notifyAdmins, notifyClient };
