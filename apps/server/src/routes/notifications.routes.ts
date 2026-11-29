import { Router } from 'express';
import { DEFAULT_SETTINGS } from '@teamrefine/shared';
import { AdminUser } from '../models/AdminUser';
import { Notification } from '../models/Notification';
import { Setting } from '../models/Setting';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, paginate } from '../utils/pagination';
import { defaultPreferences, sanitizePreferences } from '../services/notification-preferences';
import { renderNotificationEmail, resolveNotificationDetails } from '../services/notification-templates';
import { env } from '../config/env';

export const notificationsRouter = Router();
notificationsRouter.use(protect);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

notificationsRouter.get('/unread-count', authorize('notifications.read'), authorizeAny('notifications.view', 'notifications.read'), asyncHandler(async (req, res) => {
  const unread = await Notification.countDocuments({ audience: 'admin', recipient: req.user!.id, read: false, deletedAt: null });
  ok(res, { unread });
}));

notificationsRouter.get('/preferences', authorize('notifications.read'), authorizeAny('notifications.view', 'notifications.read'), asyncHandler(async (req, res) => {
  const user = await AdminUser.findById(req.user!.id).select('notificationPreferences').lean();
  ok(res, { preferences: user?.notificationPreferences ?? defaultPreferences() });
}));

notificationsRouter.put('/preferences', authorize('notifications.write'), authorizeAny('notifications.manage', 'notifications.write'), asyncHandler(async (req, res) => {
  const preferences = sanitizePreferences(req.body?.preferences ?? req.body);
  await AdminUser.updateOne({ _id: req.user!.id }, { $set: { notificationPreferences: preferences } });
  ok(res, { preferences }, 'Notification preferences saved');
}));

notificationsRouter.post('/preview', authorize('notifications.write'), authorizeAny('notifications.manage', 'notifications.write'), asyncHandler(async (req, res) => {
  const settings = await Setting.findOne({ key: 'main' }).lean();
  const details = await resolveNotificationDetails(
    req.body?.entity ? String(req.body.entity) : undefined,
    req.body?.entityId ? String(req.body.entityId) : undefined,
    settings?.currencySymbol || DEFAULT_SETTINGS.currencySymbol,
  );
  const rendered = renderNotificationEmail({
    type: String(req.body?.type ?? 'System'),
    title: String(req.body?.title ?? 'Notification preview'),
    message: String(req.body?.message ?? 'This is how your notification email will look.'),
    companyName: settings?.companyName || DEFAULT_SETTINGS.companyName,
    accent: settings?.theme?.accent,
    logoUrl: settings?.logoUrl,
    link: req.body?.link ? String(req.body.link) : undefined,
    appUrl: env.CLIENT_URL,
    timestamp: new Date(req.body?.timestamp ?? Date.now()),
    details,
  });
  ok(res, rendered);
}));

notificationsRouter.get('/', authorize('notifications.read'), authorizeAny('notifications.view', 'notifications.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter: Record<string, unknown> = { audience: 'admin', recipient: req.user!.id, deletedAt: null };
  if (req.query.unread === 'true') filter.read = false;
  if (req.query.read === 'true') filter.read = true;
  if (req.query.type) filter.type = String(req.query.type);
  if (req.query.category) filter.category = String(req.query.category);
  if (req.query.priority) filter.priority = String(req.query.priority);
  if (req.query.entity) filter.entity = String(req.query.entity);
  if (req.query.entityId) filter.entityId = String(req.query.entityId);
  const searchTerm = req.query.q ?? req.query.search;
  if (searchTerm) {
    const pattern = new RegExp(escapeRegex(String(searchTerm)), 'i');
    filter.$or = [{ title: pattern }, { message: pattern }, { type: pattern }, { category: pattern }];
  }

  const [notifications, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ audience: 'admin', recipient: req.user!.id, read: false, deletedAt: null }),
  ]);
  ok(res, { ...paginate(notifications, total, page, limit), unread });
}));

notificationsRouter.post('/read-all', authorize('notifications.write'), authorizeAny('notifications.manage', 'notifications.write'), asyncHandler(async (req, res) => {
  const result = await Notification.updateMany(
    { audience: 'admin', recipient: req.user!.id, read: false, deletedAt: null },
    { $set: { read: true, readAt: new Date() } },
  );
  ok(res, { updated: result.modifiedCount }, 'All notifications marked as read');
}));

notificationsRouter.put('/read-all', authorize('notifications.write'), authorizeAny('notifications.manage', 'notifications.write'), asyncHandler(async (req, res) => {
  const result = await Notification.updateMany(
    { audience: 'admin', recipient: req.user!.id, read: false, deletedAt: null },
    { $set: { read: true, readAt: new Date() } },
  );
  ok(res, { updated: result.modifiedCount }, 'All notifications marked as read');
}));

notificationsRouter.post('/:id/read', authorize('notifications.write'), authorizeAny('notifications.manage', 'notifications.write'), asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user!.id, deletedAt: null },
    { $set: { read: true, readAt: new Date() } },
    { new: true },
  );
  if (!notification) throw ApiError.notFound('Notification not found');
  ok(res, notification, 'Marked as read');
}));

notificationsRouter.post('/:id/unread', authorize('notifications.write'), authorizeAny('notifications.manage', 'notifications.write'), asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user!.id, deletedAt: null },
    { $set: { read: false, readAt: undefined } },
    { new: true },
  );
  if (!notification) throw ApiError.notFound('Notification not found');
  ok(res, notification, 'Marked as unread');
}));

notificationsRouter.put('/:id', authorize('notifications.write'), authorizeAny('notifications.manage', 'notifications.write'), asyncHandler(async (req, res) => {
  const notification = await Notification.findOne({ _id: req.params.id, recipient: req.user!.id, deletedAt: null });
  if (!notification) throw ApiError.notFound('Notification not found');
  if (req.body?.read === true || req.body?.isRead === true) {
    notification.read = true;
    notification.readAt = new Date();
  } else if (req.body?.read === false || req.body?.isRead === false) {
    notification.read = false;
    notification.readAt = undefined;
  }
  if (req.body?.deleted === true) notification.deletedAt = new Date();
  await notification.save({ validateBeforeSave: false });
  ok(res, notification, 'Notification updated');
}));

notificationsRouter.delete('/:id', authorize('notifications.write'), authorizeAny('notifications.manage', 'notifications.write'), asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user!.id, deletedAt: null },
    { $set: { deletedAt: new Date() } },
    { new: true },
  );
  if (!notification) throw ApiError.notFound('Notification not found');
  ok(res, { deleted: true }, 'Notification removed');
}));
