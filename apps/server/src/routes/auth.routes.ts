import { Router, type Request, type Response } from 'express';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { isFullAccessRole } from '@teamrefine/shared';
import { env } from '../config/env';
import { AdminUser } from '../models/AdminUser';
import { protect } from '../middleware/auth';
import { avatarUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { authLimiter } from '../middleware/rateLimit';
import { asyncHandler, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { recordAudit } from '../services/audit';
import { sendMail, emailConfigured } from '../services/email';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const profileSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().email(),
  phone: z.string().trim().max(30).optional(),
  title: z.string().trim().max(120).optional(),
}).strict();

const parseDurationMs = (value: string, fallback: number): number => {
  const match = /^(\d+)\s*(ms|s|m|h|d)$/i.exec(value.trim());
  if (!match) return fallback;
  const multipliers: Record<string, number> = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return Number(match[1]) * multipliers[match[2].toLowerCase()];
};

const ACCESS_COOKIE_MAX_AGE = parseDurationMs(env.JWT_EXPIRES_IN, 8 * 60 * 60 * 1000);
const REFRESH_COOKIE_MAX_AGE = parseDurationMs(env.JWT_REFRESH_EXPIRES_IN, 7 * 24 * 60 * 60 * 1000);

const isSecureRequest = (req: Request) => req.secure || env.NODE_ENV === 'production';

const cookieBase = (secure: boolean) => ({
  httpOnly: true,
  secure,
  sameSite: (secure ? 'none' : 'lax') as 'none' | 'lax',
  path: '/',
});

const tokensFor = (user: { _id: unknown; email: string; role: string; sessionVersion?: number }) => {
  const payload = { sub: String(user._id), email: user.email, role: user.role, ver: user.sessionVersion ?? 0 };
  return {
    accessToken: jwt.sign({ ...payload, type: 'access' }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] }),
    refreshToken: jwt.sign({ ...payload, type: 'refresh' }, env.JWT_REFRESH_SECRET, { expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'] }),
  };
};

const publicUser = (user: InstanceType<typeof AdminUser>) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  role: user.role,
  permissions: isFullAccessRole(user.role) ? ['*'] : user.permissions,
  dataScopes: user.dataScopes ?? {},
  workspaceId: user.workspaceId,
  teamIds: user.teamIds ?? [],
  title: user.title,
  phone: user.phone,
  avatar: user.avatar,
  mfaEnabled: user.mfaEnabled,
  lastLoginAt: user.lastLoginAt,
});

const issueSession = (req: Request, res: Response, user: InstanceType<typeof AdminUser>) => {
  const secure = isSecureRequest(req);
  const tokens = tokensFor(user);
  res.cookie('accessToken', tokens.accessToken, { ...cookieBase(secure), maxAge: ACCESS_COOKIE_MAX_AGE });
  res.cookie('refreshToken', tokens.refreshToken, { ...cookieBase(secure), maxAge: REFRESH_COOKIE_MAX_AGE });
};

const clearSessionCookies = (req: Request, res: Response) => {
  const secure = isSecureRequest(req);
  res.clearCookie('accessToken', cookieBase(secure));
  res.clearCookie('refreshToken', cookieBase(secure));
};

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const MFA_DIGITS = 6;
const MFA_PERIOD_SECONDS = 30;
const MFA_WINDOW_STEPS = 1;

export function generateTotpSecret(bytes = 20): string {
  const buffer = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let secret = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      secret += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) secret += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return secret;
}

function decodeBase32(secret: string): Buffer {
  const normalized = secret.toUpperCase().replace(/[\s=-]/g, '');
  if (!normalized || /[^A-Z2-7]/.test(normalized)) throw ApiError.badRequest('Invalid TOTP secret');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of normalized) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totpForCounter(key: Buffer, counter: number): string {
  const message = Buffer.alloc(8);
  message.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  message.writeUInt32BE(counter >>> 0, 4);
  const digest = crypto.createHmac('sha1', key).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const code = ((digest[offset] & 0x7f) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];
  return String(code % 10 ** MFA_DIGITS).padStart(MFA_DIGITS, '0');
}

export function verifyTotp(secret: string, code: string, now = Date.now()): boolean {
  if (!new RegExp(`^\\d{${MFA_DIGITS}}$`).test(code)) return false;
  const key = decodeBase32(secret);
  const counter = Math.floor(now / 1000 / MFA_PERIOD_SECONDS);
  for (let step = -MFA_WINDOW_STEPS; step <= MFA_WINDOW_STEPS; step += 1) {
    const expected = totpForCounter(key, Math.max(0, counter + step));
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code))) return true;
  }
  return false;
}

export function buildOtpauthUri(secret: string, email: string): string {
  const query = new URLSearchParams({
    secret,
    issuer: env.MFA_ISSUER,
    algorithm: 'SHA1',
    digits: String(MFA_DIGITS),
    period: String(MFA_PERIOD_SECONDS),
  });
  return `otpauth://totp/${encodeURIComponent(env.MFA_ISSUER)}:${encodeURIComponent(email)}?${query.toString()}`;
}

const mfaTokenSchema = z.object({ mfaToken: z.string().min(1), code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits') });
const mfaCodeSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits') });

authRouter.post('/login', authLimiter, validate(loginSchema), asyncHandler(async (req, res) => {
  const { email, password } = req.body as z.infer<typeof loginSchema>;
  const user = await AdminUser.findOne({ email: email.toLowerCase() }).select('+passwordHash');

  if (!user || !user.isActive) throw ApiError.unauthorized('Invalid email or password');
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw ApiError.unauthorized('Account temporarily locked due to failed login attempts');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= 5) {
      user.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      user.failedLoginAttempts = 0;
    }
    await user.save({ validateBeforeSave: false });
    await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'login', req, actorName: email, changes: [{ field: 'login', current: 'failed' }] });
    throw ApiError.unauthorized('Invalid email or password');
  }

  user.failedLoginAttempts = 0;
  user.lockedUntil = undefined;
  user.lastLoginAt = new Date();
  user.lastLoginIp = req.ip;
  await user.save({ validateBeforeSave: false });

  if (user.mfaEnabled) {
    const mfaToken = jwt.sign({ sub: String(user._id), purpose: 'mfa', ver: user.sessionVersion ?? 0 }, env.JWT_SECRET, {
      expiresIn: env.MFA_TOKEN_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
    await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'login', req, actorName: user.name, changes: [{ field: 'login', current: 'mfa_required' }] });
    ok(res, { mfaRequired: true, mfaToken, user: publicUser(user) }, 'MFA verification required');
    return;
  }

  issueSession(req, res, user);
  await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'login', req, actorName: user.name, changes: [{ field: 'login', current: 'success' }] });

  ok(res, { user: publicUser(user) }, 'Login successful');
}));

authRouter.post('/mfa/setup', protect, asyncHandler(async (req, res) => {
  const user = await AdminUser.findById(req.user!.id);
  if (!user || !user.isActive) throw ApiError.unauthorized();
  if (user.mfaEnabled) throw ApiError.conflict('MFA is already enabled');

  const secret = generateTotpSecret();
  user.mfaPendingSecret = secret;
  await user.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'update', req, changes: [{ field: 'mfaPendingSecret', current: 'generated' }] });

  ok(res, {
    secret,
    otpauthUri: buildOtpauthUri(secret, user.email),
    digits: MFA_DIGITS,
    period: MFA_PERIOD_SECONDS,
    algorithm: 'SHA1',
  }, 'MFA setup started');
}));

authRouter.post('/mfa/activate', protect, authLimiter, validate(mfaCodeSchema), asyncHandler(async (req, res) => {
  const { code } = req.body as z.infer<typeof mfaCodeSchema>;
  const user = await AdminUser.findById(req.user!.id).select('+mfaPendingSecret +mfaSecret');
  if (!user || !user.isActive) throw ApiError.unauthorized();
  if (!user.mfaPendingSecret) throw ApiError.badRequest('Start MFA setup before activating');

  if (!verifyTotp(user.mfaPendingSecret, code)) {
    await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'update', req, changes: [{ field: 'mfaActivation', current: 'failed' }] });
    throw ApiError.badRequest('Invalid verification code');
  }

  user.mfaSecret = user.mfaPendingSecret;
  user.mfaEnabled = true;
  user.mfaPendingSecret = undefined;
  await user.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'update', req, changes: [{ field: 'mfaEnabled', previous: false, current: true }] });

  ok(res, { mfaEnabled: true }, 'MFA activated');
}));

authRouter.post('/mfa/verify', authLimiter, validate(mfaTokenSchema), asyncHandler(async (req, res) => {
  const { mfaToken, code } = req.body as z.infer<typeof mfaTokenSchema>;
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(mfaToken, env.JWT_SECRET) as jwt.JwtPayload;
  } catch {
    throw ApiError.unauthorized('Invalid or expired MFA token');
  }
  if (payload.purpose !== 'mfa' || !payload.sub) throw ApiError.unauthorized('Invalid MFA token');

  const user = await AdminUser.findById(payload.sub).select('+mfaSecret');
  if (!user || !user.isActive) throw ApiError.unauthorized('Account is inactive or no longer exists');
  if (user.lockedUntil && user.lockedUntil > new Date()) throw ApiError.unauthorized('Account temporarily locked');
  if ((payload.ver ?? 0) !== (user.sessionVersion ?? 0)) throw ApiError.unauthorized('Invalid or expired MFA token');

  if (!user.mfaEnabled || !user.mfaSecret || !verifyTotp(user.mfaSecret, code)) {
    await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'login', req, actorName: user.name, changes: [{ field: 'mfa', current: 'failed' }] });
    throw ApiError.unauthorized('Invalid or expired verification code');
  }

  issueSession(req, res, user);
  await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'login', req, actorName: user.name, changes: [{ field: 'mfa', current: 'verified' }, { field: 'login', current: 'success' }] });

  ok(res, { user: publicUser(user) }, 'Login successful');
}));

authRouter.post('/mfa/disable', protect, authLimiter, validate(mfaCodeSchema), asyncHandler(async (req, res) => {
  const { code } = req.body as z.infer<typeof mfaCodeSchema>;
  const user = await AdminUser.findById(req.user!.id).select('+mfaSecret +mfaPendingSecret');
  if (!user || !user.isActive) throw ApiError.unauthorized();
  if (!user.mfaEnabled || !user.mfaSecret) throw ApiError.badRequest('MFA is not enabled');

  if (!verifyTotp(user.mfaSecret, code)) {
    await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'update', req, changes: [{ field: 'mfaDisable', current: 'failed' }] });
    throw ApiError.badRequest('Invalid verification code');
  }

  user.mfaSecret = undefined;
  user.mfaPendingSecret = undefined;
  user.mfaEnabled = false;
  await user.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'update', req, changes: [{ field: 'mfaEnabled', previous: true, current: false }] });

  ok(res, { mfaEnabled: false }, 'MFA disabled');
}));

authRouter.post('/refresh', asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken as string | undefined;
  if (!token) throw ApiError.unauthorized('Refresh token required');
  try {
    const payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as jwt.JwtPayload;
    if (payload.type !== 'refresh' || !payload.sub) throw new Error('Invalid type');
    const user = await AdminUser.findById(payload.sub);
    if (!user || !user.isActive) throw new Error('Inactive user');
    if ((payload.ver ?? 0) !== (user.sessionVersion ?? 0)) throw new Error('Stale session');
    issueSession(req, res, user);
    ok(res, { refreshed: true }, 'Session refreshed');
  } catch {
    throw ApiError.unauthorized('Invalid or expired refresh token');
  }
}));

authRouter.post('/logout', protect, asyncHandler(async (req, res) => {
  await AdminUser.updateOne({ _id: req.user!.id }, { $inc: { sessionVersion: 1 } });
  clearSessionCookies(req, res);
  await recordAudit({ entity: 'AdminUser', entityId: req.user!.id, action: 'logout', req });
  ok(res, { loggedOut: true }, 'Logged out successfully');
}));

authRouter.get('/me', protect, asyncHandler(async (req, res) => {
  const user = await AdminUser.findById(req.user!.id);
  if (!user) throw ApiError.unauthorized();
  ok(res, publicUser(user));
}));

authRouter.patch('/me', protect, avatarUpload.single('photo'), asyncHandler(async (req, res) => {
  const uploadedPhoto = req.file;
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    if (uploadedPhoto) await fs.unlink(uploadedPhoto.path).catch(() => undefined);
    throw ApiError.badRequest('Invalid profile details');
  }

  try {
    const data = parsed.data;
    const user = await AdminUser.findById(req.user!.id);
    if (!user || !user.isActive) throw ApiError.unauthorized();

    const email = data.email.toLowerCase();
    if (await AdminUser.exists({ email, _id: { $ne: user._id } })) {
      throw ApiError.conflict('A user with this email already exists');
    }

    const changes: { field: string; previous?: unknown; current?: unknown }[] = [];
    const applyChange = (field: string, previous: unknown, current: unknown) => {
      if (previous !== current) changes.push({ field, previous: previous ?? undefined, current: current ?? undefined });
    };

    applyChange('name', user.name, data.name);
    applyChange('email', user.email, email);
    if (data.phone !== undefined) applyChange('phone', user.phone, data.phone);
    if (data.title !== undefined) applyChange('title', user.title, data.title);

    user.name = data.name;
    user.email = email;
    if (data.phone !== undefined) user.phone = data.phone;
    if (data.title !== undefined) user.title = data.title;
    if (uploadedPhoto) {
      user.avatar = path.relative(env.UPLOAD_DIR, uploadedPhoto.path);
      applyChange('avatar', undefined, 'updated');
    }

    await user.save();
    await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'update', req, changes });
    ok(res, publicUser(user), 'Profile updated');
  } catch (error) {
    if (uploadedPhoto) await fs.unlink(uploadedPhoto.path).catch(() => undefined);
    throw error;
  }
}));

authRouter.post('/forgot-password', authLimiter, asyncHandler(async (req, res) => {
  const email = String(req.body?.email ?? '').toLowerCase();
  let devToken: string | undefined;
  const user = await AdminUser.findOne({ email }).select('+passwordResetTokenHash');

  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    user.passwordResetTokenHash = crypto.createHash('sha256').update(token).digest('hex');
    user.passwordResetExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save({ validateBeforeSave: false });
    if (emailConfigured()) {
      const link = `${env.CLIENT_URL}/reset-password?token=${token}`;
      await sendMail({ to: email, subject: 'Reset your TeamRefine CRM password', text: `Use this link to reset your password: ${link}\nThis link expires in 30 minutes.` });
    }
    if (env.NODE_ENV !== 'production') devToken = token;
  }

  ok(res, { emailSent: true, ...(devToken ? { devToken } : {}) }, 'If the email exists, a reset link has been sent');
}));

authRouter.post('/reset-password', authLimiter, asyncHandler(async (req, res) => {
  const token = String(req.body?.token ?? '');
  const password = String(req.body?.password ?? '');
  if (!token || password.length < 8) throw ApiError.badRequest('A valid token and password of at least 8 characters are required');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const user = await AdminUser.findOne({ passwordResetTokenHash: hash, passwordResetExpires: { $gt: new Date() } }).select('+passwordResetTokenHash +passwordHash');
  if (!user) throw ApiError.badRequest('Reset token is invalid or has expired');
  user.passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpires = undefined;
  user.sessionVersion += 1;
  await user.save();
  clearSessionCookies(req, res);
  await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'update', actorName: user.email, changes: [{ field: 'password', current: 'reset' }] });
  ok(res, { reset: true }, 'Password reset successfully');
}));

authRouter.post('/change-password', protect, asyncHandler(async (req, res) => {
  const current = String(req.body?.currentPassword ?? '');
  const next = String(req.body?.newPassword ?? '');
  if (next.length < 8) throw ApiError.badRequest('New password must be at least 8 characters');
  const user = await AdminUser.findById(req.user!.id).select('+passwordHash');
  if (!user || !(await bcrypt.compare(current, user.passwordHash))) throw ApiError.badRequest('Current password is incorrect');
  user.passwordHash = await bcrypt.hash(next, env.BCRYPT_ROUNDS);
  user.sessionVersion += 1;
  await user.save();
  clearSessionCookies(req, res);
  await recordAudit({ entity: 'AdminUser', entityId: String(user._id), action: 'update', req, changes: [{ field: 'password', current: 'changed' }] });
  ok(res, { changed: true }, 'Password changed successfully');
}));
