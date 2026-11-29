import type { NextFunction, Request, Response } from 'express';

type AnyRecord = Record<string, any>;

const GLOBAL_BODY_ALIASES: Record<string, string> = {
  clientId: 'client',
  projectId: 'project',
  leadId: 'lead',
  assigneeId: 'assignedTo',
  managerId: 'manager',
  quotationId: 'quotation',
  sections: 'allowedSections',
  companyEmail: 'email',
  reference: 'transactionRef',
  paidDate: 'date',
  validUntil: 'expiryDate',
};

const QUERY_ALIASES: Record<string, string> = {
  clientId: 'client',
  projectId: 'project',
  leadId: 'lead',
  relatedFollowUpId: 'relatedFollowUp',
};

function rename(obj: AnyRecord, from: string, to: string): void {
  if (!(from in obj)) return;
  const value = obj[from];
  if (value !== '' && !(to in obj)) obj[to] = value;
  delete obj[from];
}

export function normalizeRequest(req: Request, _res: Response, next: NextFunction): void {
  const route = req.path;
  const body = req.body as AnyRecord;

  if (body && typeof body === 'object' && !Array.isArray(body)) {
    for (const [from, to] of Object.entries(GLOBAL_BODY_ALIASES)) rename(body, from, to);

    if (route.startsWith('/leads') || route.startsWith('/followups') || route.startsWith('/follow-ups')) {
      rename(body, 'name', 'fullName');
      if ('budget' in body) {
        if (body.budget !== undefined && body.budget !== null && body.budget !== '') {
          body.budgetRange = String(body.budget);
        }
        delete body.budget;
      }
      rename(body, 'requirements', 'description');
      rename(body, 'title', 'notes');
      if (/\/leads\/[^/]+\/notes$/.test(route)) rename(body, 'content', 'summary');
    }

    if (route.startsWith('/projects')) {
      rename(body, 'team', 'assignedTeam');
      rename(body, 'dueDate', 'expectedDeadline');
    }

    if (route.startsWith('/quotations')) {
      if ('taxRate' in body) {
        body.tax = body.taxRate;
        delete body.taxRate;
      }
      if (Array.isArray(body.items)) {
        body.items = body.items.map((item: AnyRecord) => {
          const copy: AnyRecord = { ...item };
          rename(copy, 'rate', 'unitPrice');
          return copy;
        });
      }
      rename(body, 'notes', 'terms');
      delete body.subtotal;
      delete body.total;
    }

    if (route.includes('/updates')) {
      if ('visibleToClient' in body) {
        body.visibility = body.visibleToClient ? 'Client Visible' : 'Internal';
        delete body.visibleToClient;
      }
      delete body.progress;
      rename(body, 'content', 'description');
    }

    if (route.startsWith('/activities')) {
      rename(body, 'title', 'summary');
      rename(body, 'description', 'outcome');
    }

    if (route.startsWith('/team')) {
      if ('status' in body && !('isActive' in body)) {
        body.isActive = body.status === 'Active';
        delete body.status;
      }
    }

    if (route.startsWith('/settings')) {
      for (const key of ['_id', '__v', 'createdAt', 'updatedAt', 'emailConfigured', 'googleSheetsConfigured', 'emailSettings', 'integrationSettings', 'subscription', 'featureFlags', 'limits']) {
        delete body[key];
      }
    }
  }

  if (req.query && typeof req.query === 'object') {
    const query = req.query as AnyRecord;
    for (const [from, to] of Object.entries(QUERY_ALIASES)) rename(query, from, to);
  }

  next();
}
