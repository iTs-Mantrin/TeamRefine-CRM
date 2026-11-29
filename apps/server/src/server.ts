import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { env } from './config/env';
import { connectDB, dbStatus, disconnectDB } from './config/db';
import { logger } from './config/logger';
import { apiLimiter } from './middleware/rateLimit';
import { normalizeRequest } from './middleware/normalize';
import { errorHandler, notFound } from './middleware/error';
import { asyncHandler } from './utils/asyncHandler';
import { ApiError } from './utils/apiError';
import { AdminUser } from './models/AdminUser';
import { apiRouter } from './routes';
import { startNotificationScheduler, stopNotificationScheduler } from './services/notification-scheduler';

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

const requestStats = { total: 0, byMethod: {} as Record<string, number>, byStatusClass: {} as Record<string, number> };
app.use((req, res, next) => {
  requestStats.total += 1;
  const method = req.method.toUpperCase();
  requestStats.byMethod[method] = (requestStats.byMethod[method] ?? 0) + 1;
  res.on('finish', () => {
    const statusClass = `${Math.floor(res.statusCode / 100)}xx`;
    requestStats.byStatusClass[statusClass] = (requestStats.byStatusClass[statusClass] ?? 0) + 1;
  });
  next();
});

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin: [env.CLIENT_URL, env.PORTAL_BASE_URL.replace('/portal', '')],
  credentials: true,
}));
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());
app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev', {
  stream: { write: (message) => logger.info(message.trim()) },
}));

fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });

const monitoringAuthorized = (req: Request) => {
  if (!env.MONITORING_TOKEN) return true;
  const supplied = Buffer.from(req.header('x-monitoring-token') ?? '');
  const expected = Buffer.from(env.MONITORING_TOKEN);
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
};

const denyMonitoring = (res: Response) => {
  res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid monitoring token' } });
};

app.get('/health', (req, res) => {
  if (!monitoringAuthorized(req)) {
    denyMonitoring(res);
    return;
  }
  const db = dbStatus();
  res.status(db.connected ? 200 : 503).json({
    status: db.connected ? 'ok' : 'degraded',
    db,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/health/detailed', (req, res) => {
  if ((!env.MONITORING_TOKEN && env.NODE_ENV === 'production') || !monitoringAuthorized(req)) {
    denyMonitoring(res);
    return;
  }
  const db = dbStatus();
  res.status(db.connected ? 200 : 503).json({
    status: db.connected ? 'ok' : 'degraded',
    db,
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    requests: {
      total: requestStats.total,
      byMethod: { ...requestStats.byMethod },
      byStatusClass: { ...requestStats.byStatusClass },
    },
    timestamp: new Date().toISOString(),
  });
});

const PUBLIC_API_PATHS = new Set([
  '/auth/login',
  '/auth/mfa/verify',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
]);
const PUBLIC_API_PREFIXES = ['/portal', '/enquiry', '/enquiry-links'];

const sessionVersionGuard = asyncHandler(async (req, _res, next) => {
  if (req.headers['x-api-key'] || req.headers['x-portal-token']) return next();
  if (PUBLIC_API_PATHS.has(req.path) || PUBLIC_API_PREFIXES.some((prefix) => req.path.startsWith(prefix))) return next();

  const authorization = req.headers.authorization;
  const token = authorization?.startsWith('Bearer ')
    ? authorization.slice(7).trim()
    : (req.cookies?.accessToken as string | undefined)?.trim();
  if (!token) return next();

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
  } catch {
    return next();
  }
  if (payload.purpose === 'mfa' || payload.type !== 'access' || !payload.sub) return next();

  const user = await AdminUser.findById(payload.sub).select('sessionVersion').lean();
  if (!user) return next();
  if ((payload.ver ?? 0) !== (user.sessionVersion ?? 0)) {
    return next(new ApiError(401, 'Session has been invalidated. Please log in again', 'SESSION_INVALIDATED'));
  }
  next();
});

app.use('/api', apiLimiter, normalizeRequest, sessionVersionGuard, apiRouter);
app.use('/api', notFound);

const distPath = path.resolve(process.cwd(), '..', 'web', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
}

app.use(notFound);
app.use(errorHandler);

async function start() {
  try {
    await connectDB();
    startNotificationScheduler();
    const server = app.listen(env.PORT, () => logger.info(`TeamRefine CRM API listening on port ${env.PORT}`));
    let shuttingDown = false;
    const shutdown = () => {
      if (shuttingDown) return;
      shuttingDown = true;
      server.close(async (error) => {
        if (error) logger.error('Error closing server', { error: String(error) });
        stopNotificationScheduler();
        await disconnectDB();
        process.exit(error ? 1 : 0);
      });
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  } catch (error) {
    logger.error('Failed to start server', { error: String(error) });
    process.exit(1);
  }
}

void start();

export { app };
