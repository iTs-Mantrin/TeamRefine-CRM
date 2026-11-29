import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDedupeKey, classifyNotification } from '../src/services/notification-events';
import { allowsChannel, defaultPreferences, sanitizePreferences } from '../src/services/notification-preferences';
import { renderNotificationEmail } from '../src/services/notification-templates';

test('classifies notification categories and priorities', () => {
  assert.deepEqual(
    classifyNotification({ type: 'Milestone Completed', title: 'Milestone done', message: 'Design approved' }),
    { category: 'Milestones', priority: 'Normal' },
  );
  assert.equal(
    classifyNotification({ type: 'Payment Due', title: 'Invoice overdue', message: 'Balance pending' }).category,
    'Finance',
  );
  assert.equal(
    classifyNotification({ type: 'Security', title: 'Suspicious login', message: 'Unauthorized access' }).priority,
    'Urgent',
  );
  assert.equal(
    classifyNotification({ type: 'System', title: 'Weekly backup', message: 'Backup complete' }).category,
    'System',
  );
});

test('dedupe keys are stable within a day and differ by recipient', () => {
  const input = { type: 'New Lead', title: 'New lead', message: 'Lead added' };
  const first = buildDedupeKey(input, 'user-1', 'Lead', 'lead-1');
  const second = buildDedupeKey(input, 'user-1', 'Lead', 'lead-1');
  const other = buildDedupeKey(input, 'user-2', 'Lead', 'lead-1');
  assert.equal(first, second);
  assert.notEqual(first, other);
  assert.match(first, /New Lead\|Lead\|lead-1\|user-1\|\d{4}-\d{1,2}-\d{1,2}/);
});

test('preferences control in-app and email channels', () => {
  const user = { notificationPreferences: { Leads: { inApp: 'off', email: 'important', frequency: 'instant' } } };
  assert.equal(allowsChannel(user, 'Leads', 'inApp', 'Normal'), false);
  assert.equal(allowsChannel(user, 'Leads', 'email', 'Normal'), false);
  assert.equal(allowsChannel(user, 'Leads', 'email', 'High'), true);
  assert.equal(allowsChannel(user, 'Security', 'inApp', 'Normal', { requiredSecurity: true }), true);
  assert.equal(allowsChannel({ notificationPreferences: { Leads: { email: 'all', frequency: 'off' } } }, 'Leads', 'email', 'High'), false);
});

test('sanitizes unknown preference values', () => {
  const sanitized = sanitizePreferences({
    Leads: { inApp: 'bogus', email: 'all', frequency: 'weekly' },
    Unknown: { inApp: 'all' },
  });
  assert.equal(sanitized.Leads.inApp, 'all');
  assert.equal(sanitized.Leads.email, 'all');
  assert.equal(sanitized.Leads.frequency, 'weekly');
  assert.equal('Unknown' in sanitized, false);
  assert.equal(Object.keys(sanitized).length, Object.keys(defaultPreferences()).length);
  assert.equal(sanitized.System.inApp, 'all');
});

test('renders branded notification email with escaped details and CTA', () => {
  const rendered = renderNotificationEmail({
    type: 'New Lead',
    title: 'New <lead> added',
    message: 'A lead was added\nWe should follow up.',
    companyName: 'Modifyly',
    accent: '#123456',
    link: '/app/leads/1',
    appUrl: 'https://crm.example.com/',
    details: [
      { label: 'Lead', value: 'Asha <script>' },
      { label: 'Status', value: 'New' },
    ],
  });
  assert.match(rendered.html, /<h1[^>]*>New &lt;lead&gt; added<\/h1>/);
  assert.match(rendered.html, /Asha &lt;script&gt;/);
  assert.match(rendered.html, /href="https:\/\/crm\.example\.com\/app\/leads\/1"/);
  assert.match(rendered.html, /View in CRM/);
  assert.match(rendered.html, /#123456/);
  assert.match(rendered.text, /Lead: Asha <script>/);
  assert.match(rendered.text, /View in CRM: https:\/\/crm\.example\.com\/app\/leads\/1/);
});
