import { Router } from 'express';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { getMainSettingLean, sanitizePublicSettings, sanitizeSettingsResponse, updateMainSettings } from '../services/settings';

export const settingsRouter = Router();

settingsRouter.get('/public', asyncHandler(async (_req, res) => {
  const setting = await getMainSettingLean();
  ok(res, sanitizePublicSettings(setting));
}));

settingsRouter.use(protect);

settingsRouter.get('/', authorize('settings.read'), authorizeAny('workspaceSettings.view', 'workspaceSettings.read', 'settings.read'), asyncHandler(async (_req, res) => {
  const setting = await getMainSettingLean();
  ok(res, sanitizeSettingsResponse(setting));
}));

settingsRouter.put('/', authorize('settings.write'), authorizeAny('workspaceSettings.configure', 'workspaceSettings.edit', 'settings.configure', 'settings.write'), asyncHandler(async (req, res) => {
  const saved = await updateMainSettings(req.body, req);
  ok(res, saved, 'Settings saved');
}));
