import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { ApiError } from '../utils/apiError';

export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(new ApiError(404, `Route ${req.method} ${req.originalUrl} not found`, 'ROUTE_NOT_FOUND'));
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  let error = err as Partial<ApiError> & Error;

  if (err instanceof mongoose.Error.ValidationError) {
    error = ApiError.badRequest('Validation failed', Object.values(err.errors).map((e) => e.message));
  } else if (err instanceof mongoose.Error.CastError) {
    error = ApiError.badRequest(`Invalid value for ${err.path}`);
  } else if ((err as { code?: number }).code === 11000) {
    error = ApiError.conflict('A record with these unique values already exists');
  } else if ((err as { name?: string }).name === 'MulterError') {
    error = ApiError.badRequest((err as Error).message);
  } else if (!(err instanceof ApiError)) {
    logger.error('Unhandled error', { message: (err as Error)?.message, stack: (err as Error)?.stack, path: req.originalUrl });
    error = ApiError.internal(env.NODE_ENV === 'production' ? 'Internal server error' : String((err as Error)?.message || err));
  }

  res.status(error.statusCode || 500).json({
    success: false,
    error: {
      code: error.code || 'INTERNAL_ERROR',
      message: error.message || 'Internal server error',
      ...(error.details ? { details: error.details } : {}),
    },
  });
}
