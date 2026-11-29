import { NOTIFICATION_CATEGORIES, NOTIFICATION_PRIORITIES } from '@teamrefine/shared';

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

interface ClassifyInput {
  type: string;
  title: string;
  message: string;
  settingKey?: string;
}

const CATEGORY_RULES: Array<[NotificationCategory, RegExp]> = [
  ['Security', /security|password|mfa|suspicious|unauthori[sz]ed|failed login|sign-?in/i],
  ['Milestones', /milestone/i],
  ['Follow-ups', /follow[- ]?up/i],
  ['Tasks', /task/i],
  ['Finance', /payment|invoice|expense|quotation|billing|refund/i],
  ['Leads', /lead|enquir|prospect/i],
  ['Projects', /project|portal/i],
  ['Documents', /document|file upload|attachment/i],
  ['Team', /team|invit|role change|member/i],
  ['Reports', /report|kpi|analytics/i],
  ['Automation', /automation|workflow rule/i],
  ['Integrations', /integration|provider|sync|webhook/i],
];

const URGENT = /security|suspicious|unauthori[sz]ed|payment failed|integration error|sync failed|credentials invalid|overdue/i;
const HIGH = /due soon|deadline|approaching|lead|payment|invoice|reminder|failed|required|urgent/i;

function stringify(input: ClassifyInput): string {
  return `${input.type} ${input.title} ${input.message} ${input.settingKey ?? ''}`;
}

export function classifyNotification(input: ClassifyInput): {
  category: NotificationCategory;
  priority: NotificationPriority;
} {
  const text = stringify(input);
  const category = CATEGORY_RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? 'System';
  const priority: NotificationPriority = URGENT.test(text)
    ? 'Urgent'
    : HIGH.test(text)
      ? 'High'
      : 'Normal';
  return { category, priority };
}

export function isImportant(priority: NotificationPriority): boolean {
  return priority === 'High' || priority === 'Urgent';
}

export function buildDedupeKey(
  input: ClassifyInput,
  recipient: string,
  entity?: string,
  entityId?: string,
  period = 'day',
): string {
  const stamp = new Date();
  const bucket = period === 'day'
    ? `${stamp.getUTCFullYear()}-${stamp.getUTCMonth() + 1}-${stamp.getUTCDate()}`
    : `${stamp.getUTCFullYear()}-${stamp.getUTCMonth() + 1}-${stamp.getUTCDate()}-${stamp.getUTCHours()}`;
  return [input.type, entity ?? '', entityId ?? '', recipient, bucket].join('|');
}
