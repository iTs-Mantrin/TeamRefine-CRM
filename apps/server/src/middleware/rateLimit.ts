import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

const standardMessage = { success: false, error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests, please try again later' } };

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 1000 : 500,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: standardMessage,
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: standardMessage,
});

export const portalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: standardMessage,
});

export const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: standardMessage,
});

export const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 500 : 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: standardMessage,
});
