import { env } from '../config/env';
import { logger } from '../config/logger';
import { Milestone, Task } from '../models';
import { slaAlerts } from './automation';
import { paymentReminders } from './finance-advanced';
import { notify } from './notification';

let timer: NodeJS.Timeout | undefined;
let running = false;

export async function runNotificationSweep(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const now = new Date();
    const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const [alerts, reminders, dueTasks, dueMilestones] = await Promise.all([
      slaAlerts(),
      paymentReminders(),
      Task.find({
        deletedAt: null,
        status: { $ne: 'Completed' },
        dueDate: { $gte: now, $lte: soon },
        reminderSentAt: { $exists: false },
      }).select('taskId title dueDate').lean(),
      Milestone.find({
        deletedAt: null,
        status: { $nin: ['Completed', 'Approved'] },
        dueDate: { $gte: now, $lte: soon },
      }).select('milestoneId name dueDate').lean(),
    ]);

    await Promise.all([
      ...alerts.leads.map((lead) => notify({
        type: 'Follow-up Overdue',
        title: `Follow-up overdue: ${lead.title}`,
        message: `${lead.title} is ${lead.daysOverdue} day(s) overdue (status: ${lead.status}).`,
        entity: 'Lead',
        entityId: lead.id,
        link: `/app/leads/${lead.id}`,
      })),
      ...alerts.tasks.map((task) => notify({
        type: 'Task Overdue',
        title: `Task overdue: ${task.title}`,
        message: `${task.title} is ${task.daysOverdue} day(s) overdue (status: ${task.status}).`,
        entity: 'Task',
        entityId: task.id,
        link: `/app/tasks/${task.id}`,
      })),
      ...reminders.map((invoice) => notify({
        type: invoice.isOverdue ? 'Invoice Overdue' : 'Payment Reminder',
        title: `${invoice.isOverdue ? 'Invoice overdue' : 'Payment due soon'}: ${invoice.code}`,
        message: `${invoice.code} has a balance of ${invoice.balance} and is due ${invoice.daysUntilDue < 0 ? `${Math.abs(invoice.daysUntilDue)} day(s) ago` : `in ${invoice.daysUntilDue} day(s)`}.`,
        entity: 'Invoice',
        entityId: String(invoice._id),
        link: `/app/invoices/${String(invoice._id)}`,
      })),
      ...dueTasks.map((task) => notify({
        type: 'Task Due Soon',
        title: `Task due soon: ${task.title}`,
        message: `${task.title} is due within 24 hours.`,
        entity: 'Task',
        entityId: String(task._id),
        link: `/app/tasks/${String(task._id)}`,
      })),
      ...dueMilestones.map((milestone) => notify({
        type: 'Milestone Due Soon',
        title: `Milestone due soon: ${milestone.name}`,
        message: `${milestone.name} is due within 24 hours.`,
        entity: 'Milestone',
        entityId: String(milestone._id),
        link: `/app/milestones/${String(milestone._id)}`,
      })),
    ]);

    if (dueTasks.length) {
      await Task.updateMany(
        { _id: { $in: dueTasks.map((task) => task._id) } },
        { $set: { reminderSentAt: now } },
      );
    }
  } catch (error) {
    logger.warn('Notification sweep failed', { error: String(error) });
  } finally {
    running = false;
  }
}

export function startNotificationScheduler(intervalMs = 15 * 60 * 1000): void {
  if (env.NODE_ENV === 'test' || timer) return;
  timer = setInterval(() => void runNotificationSweep(), intervalMs);
  timer.unref?.();
  logger.info('Notification scheduler started', { intervalMs });
}

export function stopNotificationScheduler(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = undefined;
}
