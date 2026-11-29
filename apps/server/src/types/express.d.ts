import type { Schema } from 'mongoose';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  dataScopes?: Record<string, string>;
  workspaceId?: string;
  teamIds?: string[];
  authType?: 'jwt' | 'api_key';
  apiKeyId?: string;
}

export interface PortalContext {
  accessId: string;
  tokenHash: string;
  clientId: string;
  projectId: string;
  allowedSections: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      portal?: PortalContext;
      requestId?: string;
    }
  }
}

export type ObjectIdLike = Schema.Types.ObjectId | string;

export {};
