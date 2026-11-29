import { Router, type Request } from 'express';
import { z } from 'zod';
import { parse as parseCsv } from 'csv-parse/sync';
import { stringify as stringifyCsv } from 'csv-stringify/sync';
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES, DEFAULT_SETTINGS } from '@teamrefine/shared';
import { Lead } from '../models/Lead';
import { Client } from '../models/Client';
import { Project } from '../models/Project';
import { Activity } from '../models/Activity';
import { FollowUp } from '../models/FollowUp';
import { protect, authorize, authorizeAny } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { upload } from '../middleware/upload';
import { asyncHandler, ok, created } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { getPagination, getSort, paginate } from '../utils/pagination';
import { searchRegex, toObjectId } from '../utils/query';
import { nextId } from '../utils/idGenerator';
import { recordAudit, diffObjects } from '../services/audit';
import { queueSync } from '../services/sheets';
import { notifyAdmins } from '../services/notification';
import { dataScopeFilter } from '../services/rbac';

export const leadsRouter = Router();
leadsRouter.use(protect);

const leadSchema = z.object({
  fullName: z.string().min(1).max(120),
  company: z.string().optional(),
  email: z.string().email(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  linkedin: z.string().optional(),
  website: z.string().optional(),
  location: z.string().optional(),
  businessType: z.string().optional(),
  interestedService: z.string().optional(),
  description: z.string().optional(),
  budgetRange: z.string().optional(),
  source: z.enum(LEAD_SOURCES).default('Other'),
  priority: z.enum(LEAD_PRIORITIES).default('Medium'),
  status: z.enum(LEAD_STATUSES).default('New'),
  assignedTo: z.string().optional(),
  lastContactDate: z.coerce.date().optional(),
  nextFollowUpDate: z.coerce.date().optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).default([]),
  lostReason: z.string().optional(),
});

function scoped(req: Request, filter: Record<string, unknown>, module: string): Record<string, unknown> {
  return { ...filter, $and: [...((filter.$and as Record<string, unknown>[] | undefined) ?? []), dataScopeFilter(req.user, module)] };
}

function findScopedLead(req: Request, id: string) {
  return Lead.findOne(scoped(req, { _id: id, deletedAt: null }, 'leads'));
}

function leadQuery(req: Request) {
  const q = req.query;
  const regex = searchRegex(q.search as string | undefined);
  const filter: Record<string, unknown> = { deletedAt: null };
  if (regex) filter.$or = [{ fullName: regex }, { company: regex }, { email: regex }, { phone: regex }, { tags: regex }];
  if (q.status) filter.status = String(q.status);
  if (q.source) filter.source = String(q.source);
  if (q.priority) filter.priority = String(q.priority);
  if (q.assignedTo) filter.assignedTo = toObjectId(String(q.assignedTo)) ?? '';
  if (q.tag) filter.tags = String(q.tag);
  if (q.from || q.to) {
    filter.createdAt = {
      ...(q.from ? { $gte: new Date(String(q.from)) } : {}),
      ...(q.to ? { $lte: new Date(String(q.to)) } : {}),
    };
  }
  return scoped(req, filter, 'leads');
}

leadsRouter.get('/pipeline', authorize('leads.read'), asyncHandler(async (req, res) => {
  const leads = await Lead.find({ ...leadQuery(req), convertedToClient: { $exists: false } })
    .sort({ createdAt: -1 })
    .limit(500)
    .populate('assignedTo', 'name')
    .populate('createdBy', 'name')
    .lean();
  ok(res, LEAD_STATUSES.map((status) => ({
    status,
    leads: leads.filter((lead) => lead.status === status),
  })));
}));

leadsRouter.get('/export', authorize('leads.read'), authorizeAny('leads.export', 'leads.read'), asyncHandler(async (req, res) => {
  const leads = await Lead.find(leadQuery(req)).sort({ createdAt: -1 }).lean();
  const rows = leads.map((lead) => ({
    'Lead ID': lead.leadId, 'Full Name': lead.fullName, 'Company': lead.company ?? '', 'Email': lead.email,
    'Phone': lead.phone ?? '', 'Source': lead.source, 'Status': lead.status, 'Priority': lead.priority,
    'Budget': lead.budgetRange ?? '', 'Interested Service': lead.interestedService ?? '',
    'Next Follow-up': lead.nextFollowUpDate?.toISOString() ?? '', 'Tags': lead.tags.join(', '),
    'Demo': lead.isDemo ? 'DEMO' : '',
  }));
  const csv = stringifyCsv(rows, { header: true });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="leads.csv"');
  res.send(csv);
}));

leadsRouter.post('/import', authorize('leads.write'), upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('CSV file is required');
  const rows = parseCsv(req.file.buffer, { columns: true, skip_empty_lines: true, trim: true }) as Record<string, string>[];
  if (!rows.length) throw ApiError.badRequest('CSV contains no rows');
  const createdLeads = [];
  for (const row of rows.slice(0, 500)) {
    const email = row.Email || row.email;
    if (!email || !row['Full Name'] && !row.fullName) continue;
    const lead = await Lead.create({
      leadId: await nextId(DEFAULT_SETTINGS.idPrefixes.lead),
      fullName: row['Full Name'] || row.fullName,
      company: row.Company || row.company,
      email,
      phone: row.Phone || row.phone,
      description: row.Description || row.description,
      source: LEAD_SOURCES.includes((row.Source || row.source) as never) ? row.Source || row.source : 'Other',
      status: LEAD_STATUSES.includes((row.Status || row.status) as never) ? row.Status || row.status : 'New',
      tags: row.Tags ? row.Tags.split(',').map((t) => t.trim()) : [],
      createdBy: req.user?.id,
      statusHistory: [{ status: LEAD_STATUSES.includes((row.Status || row.status) as never) ? row.Status || row.status : 'New', changedAt: new Date(), changedBy: toObjectId(req.user?.id) }],
    });
    queueSync('Leads', lead.toObject());
    createdLeads.push(lead);
  }
  await recordAudit({ entity: 'Lead', entityId: 'import', action: 'create', req, changes: [{ field: 'count', current: createdLeads.length }] });
  if (createdLeads.length) {
    await notifyAdmins({ type: 'New Lead', title: 'Leads imported', message: `${createdLeads.length} lead${createdLeads.length === 1 ? '' : 's'} were imported from a CSV file.`, entity: 'Lead', entityId: 'import', link: '/app/leads', settingKey: 'newLead' });
  }
  created(res, { imported: createdLeads.length }, `${createdLeads.length} leads imported`);
}));

leadsRouter.get('/', authorize('leads.read'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = leadQuery(req);
  const [leads, total] = await Promise.all([
    Lead.find(filter).sort(getSort(req.query)).skip(skip).limit(limit).populate('assignedTo', 'name email').populate('createdBy', 'name email').lean(),
    Lead.countDocuments(filter),
  ]);
  ok(res, paginate(leads, total, page, limit));
}));

leadsRouter.get('/:id', authorize('leads.read'), asyncHandler(async (req, res) => {
  const lead = await findScopedLead(req, req.params.id)
    .populate('assignedTo', 'name email')
    .populate('createdBy', 'name email')
    .populate('convertedToClient', 'clientId name company');
  if (!lead) throw ApiError.notFound('Lead not found');
  const [activities, followUps] = await Promise.all([
    Activity.find(scoped(req, { lead: lead._id }, 'activities')).sort({ date: -1 }).limit(50).lean(),
    FollowUp.find(scoped(req, { lead: lead._id }, 'followups')).sort({ dueDate: 1 }).lean(),
  ]);
  ok(res, { ...lead.toObject(), activities, followUps });
}));

leadsRouter.post('/', authorize('leads.write'), validate(leadSchema), asyncHandler(async (req, res) => {
  const data = req.body as z.infer<typeof leadSchema>;
  const payload = {
    ...data,
    assignedTo: toObjectId(data.assignedTo),
    leadId: await nextId(DEFAULT_SETTINGS.idPrefixes.lead),
    createdBy: req.user?.id,
    statusHistory: [{ status: data.status, changedAt: new Date(), changedBy: toObjectId(req.user?.id) }],
  };
  const lead = await Lead.create(payload);
  await Activity.create({
    activityId: await nextId('ACT'),
    type: 'Note',
    lead: lead._id,
    summary: `Lead created from ${lead.source}`,
    performedBy: req.user?.id,
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Lead', entityId: lead.leadId, action: 'create', req });
  queueSync('Leads', lead.toObject());
  await notifyAdmins({ type: 'New Lead', title: 'New lead added', message: `${lead.fullName}${lead.company ? ` from ${lead.company}` : ''} was added as a new lead.`, entity: 'Lead', entityId: String(lead._id), link: `/app/leads`, settingKey: 'newLead' });
  created(res, lead, 'Lead created successfully');
}));

leadsRouter.put('/:id', authorize('leads.write'), validate(leadSchema.partial()), asyncHandler(async (req, res) => {
  const lead = await findScopedLead(req, req.params.id);
  if (!lead) throw ApiError.notFound('Lead not found');
  const before = lead.toObject();
  const updates = { ...req.body } as Record<string, unknown>;
  if ('assignedTo' in updates) updates.assignedTo = toObjectId(updates.assignedTo as string);
  Object.assign(lead, updates);
  lead.updatedBy = req.user?.id as never;
  await lead.save();
  const changes = diffObjects(before, lead.toObject());
  await recordAudit({ entity: 'Lead', entityId: lead.leadId, action: 'update', req, changes });
  queueSync('Leads', lead.toObject());
  if (before.status !== lead.status) {
    lead.statusHistory = [
      ...(lead.statusHistory ?? []),
      { status: lead.status, changedAt: new Date(), changedBy: toObjectId(req.user?.id) } as never,
    ];
    await lead.save({ validateBeforeSave: false });
    await Activity.create({ activityId: await nextId('ACT'), type: 'System', lead: lead._id, summary: `Status changed from ${before.status} to ${lead.status}`, fromStatus: before.status, toStatus: lead.status, performedBy: req.user?.id, createdBy: req.user?.id });
  }
  ok(res, lead, 'Lead updated successfully');
}));

leadsRouter.delete('/:id', authorize('leads.delete'), asyncHandler(async (req, res) => {
  const lead = await findScopedLead(req, req.params.id);
  if (!lead) throw ApiError.notFound('Lead not found');
  lead.deletedAt = new Date();
  await lead.save({ validateBeforeSave: false });
  await recordAudit({ entity: 'Lead', entityId: lead.leadId, action: 'delete', req });
  ok(res, { deleted: true }, 'Lead deleted');
}));

leadsRouter.post('/:id/notes', authorize('leads.write'), asyncHandler(async (req, res) => {
  const lead = await findScopedLead(req, req.params.id);
  if (!lead) throw ApiError.notFound('Lead not found');
  const summary = String(req.body?.summary ?? '').trim();
  if (!summary) throw ApiError.badRequest('Note is required');
  const activity = await Activity.create({
    activityId: await nextId('ACT'),
    type: req.body?.type ?? 'Note',
    lead: lead._id,
    summary,
    outcome: req.body?.outcome,
    nextAction: req.body?.nextAction,
    performedBy: req.user?.id,
    createdBy: req.user?.id,
  });
  lead.lastContactDate = new Date();
  lead.notes = summary;
  await lead.save({ validateBeforeSave: false });
  queueSync('Leads', lead.toObject());
  created(res, activity, 'Note added');
}));

leadsRouter.post('/:id/followups', authorize('leads.write'), asyncHandler(async (req, res) => {
  const lead = await findScopedLead(req, req.params.id);
  if (!lead) throw ApiError.notFound('Lead not found');
  if (!req.body?.dueDate) throw ApiError.badRequest('dueDate is required');
  const followUp = await FollowUp.create({
    followUpId: await nextId(DEFAULT_SETTINGS.idPrefixes.followup),
    lead: lead._id,
    type: req.body.type ?? 'Phone call',
    dueDate: new Date(req.body.dueDate),
    time: req.body.time,
    notes: req.body.notes,
    priority: req.body.priority ?? 'Medium',
    assignedTo: toObjectId(req.body.assignedTo),
    createdBy: req.user?.id,
  });
  lead.nextFollowUpDate = followUp.dueDate;
  await lead.save({ validateBeforeSave: false });
  queueSync('Leads', lead.toObject());
  queueSync('FollowUps', followUp.toObject());
  await notifyAdmins({ type: 'Follow-up Due', title: 'Follow-up scheduled', message: `Follow-up for ${lead.fullName} scheduled for ${followUp.dueDate.toDateString()}`, entity: 'FollowUp', entityId: String(followUp._id), settingKey: 'followUpDue' });
  created(res, followUp, 'Follow-up scheduled');
}));

leadsRouter.post('/:id/convert', authorize('leads.write'), asyncHandler(async (req, res) => {
  const lead = await findScopedLead(req, req.params.id);
  if (!lead) throw ApiError.notFound('Lead not found');
  if (lead.convertedToClient) throw ApiError.conflict('Lead has already been converted');

  const clientData = {
    clientId: await nextId(DEFAULT_SETTINGS.idPrefixes.client),
    name: lead.fullName,
    company: lead.company,
    email: lead.email,
    phone: lead.phone,
    whatsapp: lead.whatsapp,
    website: lead.website,
    businessCategory: lead.businessType,
    notes: lead.notes,
    status: 'Active',
    sourceLead: lead._id,
    tags: lead.tags,
    createdBy: req.user?.id,
  };
  const client = await Client.create(clientData);
  lead.convertedToClient = client._id as never;
  lead.convertedAt = new Date();
  lead.status = 'Won';
  await lead.save({ validateBeforeSave: false });

  await Activity.create({ activityId: await nextId('ACT'), type: 'System', lead: lead._id, client: client._id, summary: `Lead converted to client ${client.clientId}`, performedBy: req.user?.id, createdBy: req.user?.id });
  await recordAudit({ entity: 'Lead', entityId: lead.leadId, action: 'convert', req, changes: [{ field: 'convertedToClient', current: client.clientId }] });
  queueSync('Leads', lead.toObject());
  queueSync('Clients', client.toObject());
  await notifyAdmins({ type: 'Lead Converted', title: 'Lead converted to client', message: `${lead.fullName} was converted to client ${client.name || client.clientId}.`, entity: 'Client', entityId: String(client._id), link: `/app/clients`, settingKey: 'leadConverted' });
  created(res, { lead, client }, 'Lead converted to client successfully');
}));

leadsRouter.post('/:id/convert-project', authorize('leads.write'), asyncHandler(async (req, res) => {
  const lead = await findScopedLead(req, req.params.id);
  if (!lead) throw ApiError.notFound('Lead not found');
  let clientId = lead.convertedToClient;
  if (!clientId) {
    const client = await Client.create({
      clientId: await nextId(DEFAULT_SETTINGS.idPrefixes.client),
      name: lead.fullName, company: lead.company, email: lead.email, phone: lead.phone,
      whatsapp: lead.whatsapp, website: lead.website, businessCategory: lead.businessType,
      notes: lead.notes, sourceLead: lead._id, tags: lead.tags, createdBy: req.user?.id,
    });
    clientId = client._id as never;
  lead.convertedToClient = client._id as never;
    lead.convertedAt = new Date();
    lead.status = 'Won';
    await lead.save({ validateBeforeSave: false });
    queueSync('Clients', client.toObject());
  }
  const project = await Project.create({
    projectId: await nextId(DEFAULT_SETTINGS.idPrefixes.project),
    name: req.body?.name ?? `${lead.company || lead.fullName} - ${lead.interestedService || 'Project'}`,
    client: clientId,
    type: req.body?.type ?? 'Website Development',
    description: req.body?.description ?? lead.description,
    requirements: lead.description,
    budget: Number(req.body?.budget ?? 0),
    status: 'Inquiry',
    priority: lead.priority,
    assignedTeam: toObjectId(req.body?.manager) ? [toObjectId(req.body.manager)!] : [],
    createdBy: req.user?.id,
  });
  await recordAudit({ entity: 'Lead', entityId: lead.leadId, action: 'convert', req, changes: [{ field: 'project', current: project.projectId }] });
  queueSync('Leads', lead.toObject());
  queueSync('Projects', project.toObject());
  await notifyAdmins({ type: 'Lead Converted', title: 'Lead converted to project', message: `${lead.fullName} was converted to project ${project.name}.`, entity: 'Project', entityId: String(project._id), link: `/app/projects/${String(project._id)}`, settingKey: 'leadConverted' });
  created(res, project, 'Project created from lead');
}));
