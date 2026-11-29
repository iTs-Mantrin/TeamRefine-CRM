import { Router } from 'express';
import { z } from 'zod';
import { INTEGRATION_PROVIDERS } from '@teamrefine/shared';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import {
  PROVIDER_CATALOG,
  PROVIDER_ENV_KEYS,
  connectProvider,
  disconnectProvider,
  providerStatus,
  syncProvider,
} from '../services/integration-providers';

export const integrationProvidersRouter = Router();
integrationProvidersRouter.use(protect);

const providerSchema = z.enum(INTEGRATION_PROVIDERS);
const configSchema = z.record(z.union([z.string().max(2000), z.number(), z.boolean()]));

function parseBody<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw ApiError.badRequest('Validation failed', result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })));
  }
  return result.data;
}

integrationProvidersRouter.get('/config/schema', authorize('integrations.read'), authorizeAny('providers.view', 'providers.read', 'integrations.read'), asyncHandler(async (_req, res) => {
  ok(res, PROVIDER_CATALOG.map((item) => ({
    provider: item.provider,
    name: item.name,
    envKeys: PROVIDER_ENV_KEYS[item.provider],
  })));
}));

integrationProvidersRouter.get('/', authorize('integrations.read'), authorizeAny('providers.view', 'providers.read', 'integrations.read'), asyncHandler(async (_req, res) => {
  const providers = await providerStatus();
  ok(res, { catalog: PROVIDER_CATALOG, providers });
}));

integrationProvidersRouter.get('/:provider', authorize('integrations.read'), authorizeAny('providers.view', 'providers.read', 'integrations.read'), asyncHandler(async (req, res) => {
  const provider = parseBody(providerSchema, req.params.provider);
  const status = (await providerStatus()).find((item) => item.provider === provider);
  if (!status) throw ApiError.notFound('Integration provider not found');
  ok(res, status);
}));

integrationProvidersRouter.post('/:provider/connect', authorize('integrations.write'), authorizeAny('providers.manage', 'providers.edit', 'integrations.write'), asyncHandler(async (req, res) => {
  const provider = parseBody(providerSchema, req.params.provider);
  const body = parseBody(z.object({ config: configSchema.optional() }).passthrough(), req.body ?? {});
  const config = body.config ?? Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'config'));
  const status = await connectProvider(provider, config, req);
  created(res, status, `${provider} connected`);
}));

integrationProvidersRouter.post('/:provider/disconnect', authorize('integrations.write'), authorizeAny('providers.manage', 'providers.edit', 'integrations.write'), asyncHandler(async (req, res) => {
  const provider = parseBody(providerSchema, req.params.provider);
  const status = await disconnectProvider(provider, req);
  ok(res, status, `${provider} disconnected`);
}));

integrationProvidersRouter.post('/:provider/sync', authorize('integrations.write'), authorizeAny('providers.manage', 'providers.edit', 'integrations.write'), asyncHandler(async (req, res) => {
  const provider = parseBody(providerSchema, req.params.provider);
  const result = await syncProvider(provider);
  ok(res, result, `${provider} sync queued`);
}));
