import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AdminUser } from '../models/AdminUser';
import { IntegrationApiKey } from '../models/IntegrationApiKey';
import { PortalAccess, hashPortalToken } from '../models/PortalAccess';
import { Project } from '../models/Project';
import { ApiError } from '../utils/apiError';
import { asyncHandler } from '../utils/asyncHandler';
import { hashApiKey } from '../services/webhooks';
import { userHasAllPermissions, userHasAnyPermission } from '../services/rbac';

const extractBearer = (req: Request): string | undefined => {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  return (req.cookies?.accessToken as string | undefined)?.trim();
};

async function authenticateApiKey(req: Request): Promise<void> {
  const header = req.headers['x-api-key'];
  const rawKey = Array.isArray(header) ? header[0] : header;
  if (!rawKey || !rawKey.startsWith('tr_live_')) throw ApiError.unauthorized('A valid API key is required');

  const apiKey = await IntegrationApiKey.findOne({ keyHash: hashApiKey(rawKey), revokedAt: null, deletedAt: null }).select('+keyHash');
  if (!apiKey || (apiKey.expiresAt && apiKey.expiresAt <= new Date())) {
    throw ApiError.unauthorized('API key is invalid, revoked, or expired');
  }
  const owner = apiKey.createdBy ? await AdminUser.findById(apiKey.createdBy).select('name email role isActive permissions dataScopes workspaceId teamIds') : null;
  if (!owner || !owner.isActive) throw ApiError.unauthorized('The API key owner is inactive or unavailable');

  apiKey.lastUsedAt = new Date();
  await apiKey.save({ validateBeforeSave: false });
  req.user = {
    id: String(owner._id), email: owner.email, name: owner.name, role: owner.role,
    permissions: apiKey.permissions, authType: 'api_key', apiKeyId: String(apiKey._id),
    workspaceId: owner.workspaceId, teamIds: owner.teamIds ?? [], dataScopes: owner.dataScopes ?? {},
  };
}

export const protect = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (req.headers['x-api-key']) {
    await authenticateApiKey(req);
    next();
    return;
  }
  const token = extractBearer(req);
  if (!token) throw ApiError.unauthorized('Please log in to continue');

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
  } catch {
    throw ApiError.unauthorized('Your session has expired. Please log in again');
  }

  if (payload.purpose === 'mfa' || payload.type !== 'access' || !payload.sub) throw ApiError.unauthorized('Invalid token');

  const user = await AdminUser.findById(payload.sub).select('+passwordHash');
  if (!user || !user.isActive) throw ApiError.unauthorized('Account is inactive or no longer exists');
  if (user.lockedUntil && user.lockedUntil > new Date()) throw ApiError.unauthorized('Account temporarily locked');
  if ((payload.ver ?? 0) !== (user.sessionVersion ?? 0)) throw ApiError.unauthorized('Session has been invalidated. Please log in again');

  req.user = {
    id: String(user._id),
    email: user.email,
    name: user.name,
    role: user.role,
    permissions: user.permissions,
    authType: 'jwt',
    workspaceId: user.workspaceId,
    teamIds: user.teamIds ?? [],
    dataScopes: user.dataScopes ?? {},
  };
  next();
});

export const apiKeyAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  await authenticateApiKey(req);
  next();
});

export const authorize = (...permissions: string[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!userHasAllPermissions(req.user, ...permissions)) {
      return next(ApiError.forbidden(`Missing permission: ${permissions.join(', ')}`));
    }
    next();
  };

export const authorizeAny = (...permissions: string[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!userHasAnyPermission(req.user, ...permissions)) {
      return next(ApiError.forbidden(`Missing permission: ${permissions.join(' or ')}`));
    }
    next();
  };

export const portalAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const raw =
    (req.headers['x-portal-token'] as string | undefined) ||
    (req.cookies?.portalToken as string | undefined);

  if (!raw) throw ApiError.unauthorized('Portal token is required');

  const tokenHash = hashPortalToken(raw);
  const access = await PortalAccess.findOne({ tokenHash, isActive: true });

  if (!access) throw ApiError.unauthorized('This portal link is invalid or has been revoked');
  if (access.expiresAt && access.expiresAt.getTime() < Date.now()) {
    throw ApiError.unauthorized('This portal link has expired');
  }

  const project = await Project.findById(access.project).select('archived').lean();
  if (!project || project.archived) throw ApiError.unauthorized('This portal is no longer available');

  access.lastAccessedAt = new Date();
  access.accessCount += 1;
  await access.save({ validateBeforeSave: false });

  req.portal = {
    accessId: String(access._id),
    tokenHash,
    clientId: String(access.client),
    projectId: String(access.project),
    allowedSections: access.allowedSections,
  };
  next();
});

export const requireSection = (section: string) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.portal) return next(ApiError.unauthorized());
    if (!req.portal.allowedSections.includes(section)) {
      return next(ApiError.forbidden('This section is not available in your portal'));
    }
    next();
  };
