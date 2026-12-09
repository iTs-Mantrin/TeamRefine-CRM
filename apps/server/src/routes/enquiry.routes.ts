import { Router } from 'express';
import { z } from 'zod';
import { DEFAULT_SETTINGS, ENQUIRY_TYPES, OTP_CHANNELS } from '@teamrefine/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { Lead } from '../models/Lead';
import { Activity } from '../models/Activity';
import { Setting } from '../models/Setting';
import { EnquiryLink, hashEnquiryToken } from '../models/EnquiryLink';
import { EnquirySubmission } from '../models/EnquirySubmission';
import { EnquiryVerification } from '../models/EnquiryVerification';
import { enquiryLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { asyncHandler, created, ok } from '../utils/asyncHandler';
import { ApiError } from '../utils/apiError';
import { nextId } from '../utils/idGenerator';
import { recordAudit } from '../services/audit';
import { queueSync } from '../services/sheets';
import { notifyAdmins } from '../services/notification';
import { emailConfigured } from '../services/email';
import { whatsappConfigured } from '../services/whatsapp';
import {
  canConsumeVerification,
  canVerifyOtp,
  deliverOtp,
  generateOtpCode,
  generateVerificationToken,
  hashOtpCode,
  hashVerificationToken,
  isWithinOtpResendCooldown,
  normalizeOtpContact,
  remainingOtpAttempts,
  verifyOtpCode,
  verifyVerificationToken,
} from '../services/otp';

export const enquiryRouter = Router();
enquiryRouter.use(enquiryLimiter);

const phoneSchema = z.string().trim().min(8).max(25).regex(/^[+\d][\d\s()-]*$/, 'Enter a valid phone number');

const sendOtpSchema = z
  .object({
    channel: z.enum(OTP_CHANNELS),
    email: z.string().trim().email().optional(),
    phone: phoneSchema.optional(),
  })
  .refine((data) => (data.channel === 'email' ? Boolean(data.email) : Boolean(data.phone)), {
    message: 'A valid email or phone number is required for the selected channel',
    path: ['channel'],
  });

const verifyOtpSchema = z
  .object({
    channel: z.enum(OTP_CHANNELS),
    email: z.string().trim().email().optional(),
    phone: phoneSchema.optional(),
    code: z.string().regex(new RegExp(`^\\d{${env.OTP_LENGTH}}$`), `Code must be ${env.OTP_LENGTH} digits`),
  })
  .refine((data) => (data.channel === 'email' ? Boolean(data.email) : Boolean(data.phone)), {
    message: 'A valid email or phone number is required for the selected channel',
    path: ['channel'],
  });

const submitSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email(),
    phone: phoneSchema,
    company: z.string().trim().max(160).optional(),
    enquiryType: z.enum(ENQUIRY_TYPES),
    serviceType: z.string().trim().max(120).optional(),
    preferredDate: z.coerce.date().optional(),
    preferredTime: z.string().trim().max(40).optional(),
    message: z.string().trim().max(5000).optional(),
    budgetRange: z.string().trim().max(120).optional(),
    emailVerificationToken: z.string().min(10).optional(),
    phoneVerificationToken: z.string().min(10).optional(),
  });

// Temporarily disabled. Set to true to require email + phone OTP verification before submission.
const REQUIRE_VERIFICATION: boolean = false;

async function resolveLink(token: string) {
  const link = await EnquiryLink.findOne({ tokenHash: hashEnquiryToken(token), deletedAt: null });
  if (!link || !link.isActive || link.revokedAt) {
    throw ApiError.notFound('This enquiry link is invalid or has been revoked');
  }
  if (link.expiresAt && link.expiresAt.getTime() <= Date.now()) {
    throw ApiError.notFound('This enquiry link has expired');
  }
  return link;
}

function contactFor(channel: 'email' | 'phone', data: { email?: string; phone?: string }): string {
  const contact = channel === 'email' ? data.email : data.phone;
  if (!contact) throw ApiError.badRequest('Contact details are required');
  return normalizeOtpContact(channel, contact);
}

enquiryRouter.get('/:token', asyncHandler(async (req, res) => {
  const link = await resolveLink(req.params.token);
  const setting = await Setting.findOne({ key: 'main' }).lean();
  link.lastAccessedAt = new Date();
  await link.save({ validateBeforeSave: false });
  ok(res, {
    label: link.label || 'Project enquiry',
    description: link.description,
    enquiryType: link.enquiryType,
    companyName: setting?.companyName || 'TeamRefine Solutions',
    enquiryTypes: link.enquiryTypes?.length ? link.enquiryTypes : ENQUIRY_TYPES,
    otpTtlMinutes: env.OTP_TTL_MINUTES,
    emailDelivery: emailConfigured(),
    whatsappDelivery: whatsappConfigured(),
  });
}));

enquiryRouter.post('/:token/otp/send', validate(sendOtpSchema), asyncHandler(async (req, res) => {
  const link = await resolveLink(req.params.token);
  const data = req.body as z.infer<typeof sendOtpSchema>;
  const contact = contactFor(data.channel, data);

  const cooldownStart = new Date(Date.now() - 60_000);
  const recent = await EnquiryVerification.findOne({
    link: link._id,
    channel: data.channel,
    contact,
    createdAt: { $gt: cooldownStart },
  }).lean();
  if (recent && isWithinOtpResendCooldown(recent.createdAt)) {
    throw ApiError.tooMany('Please wait a minute before requesting another code');
  }

  const code = generateOtpCode();
  const expiresAt = new Date(Date.now() + env.OTP_TTL_MINUTES * 60_000);

  const setting = await Setting.findOne({ key: 'main' }).lean();
  const result = await deliverOtp(data.channel, contact, code, setting?.companyName || 'TeamRefine Solutions');
  if (!result.delivered) {
    throw ApiError.serviceUnavailable(`${data.channel === 'email' ? 'Email' : 'WhatsApp'} delivery is currently unavailable. Please contact the link owner.`);
  }

  await EnquiryVerification.create({
    link: link._id,
    channel: data.channel,
    contact,
    codeHash: hashOtpCode(data.channel, contact, code),
    expiresAt,
  });

  created(res, {
    channel: data.channel,
    contact,
    expiresAt,
    delivered: true,
  }, 'Verification code sent');
}));

enquiryRouter.post('/:token/otp/verify', validate(verifyOtpSchema), asyncHandler(async (req, res) => {
  const link = await resolveLink(req.params.token);
  const data = req.body as z.infer<typeof verifyOtpSchema>;
  const contact = contactFor(data.channel, data);
  const verification = await EnquiryVerification.findOne({
    link: link._id,
    channel: data.channel,
    contact,
    verifiedAt: { $exists: false },
  })
    .select('+codeHash')
    .sort({ createdAt: -1 });
  if (!verification || !canVerifyOtp(verification)) {
    throw ApiError.badRequest('The code is invalid or expired. Please request a new one.');
  }

  if (!verifyOtpCode(data.channel, contact, data.code, verification.codeHash)) {
    verification.attempts += 1;
    await verification.save({ validateBeforeSave: false });
    throw ApiError.badRequest(`Invalid code. ${remainingOtpAttempts(verification.attempts)} attempts remaining.`);
  }

  const verificationToken = generateVerificationToken();
  const verificationExpiresAt = new Date(Date.now() + env.OTP_VERIFICATION_TTL_MINUTES * 60_000);
  verification.codeHash = '';
  verification.verifiedAt = new Date();
  verification.verificationHash = hashVerificationToken(verificationToken);
  verification.verificationExpiresAt = verificationExpiresAt;
  await verification.save({ validateBeforeSave: false });

  ok(res, { channel: data.channel, verificationToken, expiresAt: verificationExpiresAt }, `${data.channel === 'email' ? 'Email' : 'Phone'} verified`);
}));

async function consumeVerification(linkId: string, channel: 'email' | 'phone', contact: string, token: string) {
  const verification = await EnquiryVerification.findOne({
    link: linkId,
    channel,
    contact,
    verificationHash: hashVerificationToken(token),
    verifiedAt: { $exists: true },
    consumedAt: { $exists: false },
    verificationExpiresAt: { $gt: new Date() },
  })
    .select('+verificationHash');
  if (!verification || !canConsumeVerification(verification) || !verifyVerificationToken(token, verification.verificationHash as string)) {
    throw ApiError.badRequest(`${channel === 'email' ? 'Email' : 'Phone'} verification is missing, invalid or expired`);
  }
  return verification;
}

enquiryRouter.post('/:token/submit', validate(submitSchema), asyncHandler(async (req, res) => {
  const link = await resolveLink(req.params.token);
  const data = req.body as z.infer<typeof submitSchema>;
  const allowedTypes: string[] = link.enquiryType
    ? [link.enquiryType]
    : link.enquiryTypes?.length
      ? link.enquiryTypes
      : [...ENQUIRY_TYPES];
  if (!allowedTypes.includes(data.enquiryType)) {
    throw ApiError.badRequest('The selected enquiry type is not available for this link');
  }
  const enquiryType = link.enquiryType || data.enquiryType;
  const email = normalizeOtpContact('email', data.email);
  const phone = normalizeOtpContact('phone', data.phone);

  let consumedVerificationIds: unknown[] = [];
  let emailVerified = false;
  let phoneVerified = false;
  if (REQUIRE_VERIFICATION) {
    if (!data.emailVerificationToken || !data.phoneVerificationToken) {
      throw ApiError.badRequest('Email and phone verification are required');
    }
    const [emailVerification, phoneVerification] = await Promise.all([
      consumeVerification(String(link._id), 'email', email, data.emailVerificationToken),
      consumeVerification(String(link._id), 'phone', phone, data.phoneVerificationToken),
    ]);
    consumedVerificationIds = [emailVerification._id, phoneVerification._id];
    emailVerified = true;
    phoneVerified = true;
  }

  const description = [
    data.message,
    data.serviceType ? `Service: ${data.serviceType}` : '',
    data.budgetRange ? `Budget: ${data.budgetRange}` : '',
    data.preferredTime ? `Preferred time: ${data.preferredTime}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const lead = await Lead.create({
    leadId: await nextId(DEFAULT_SETTINGS.idPrefixes.lead),
    fullName: data.fullName,
    email,
    phone,
    company: data.company,
    interestedService: data.serviceType || enquiryType,
    description: description || `Enquiry submitted via ${link.label || 'Enquiry Link'}`,
    budgetRange: data.budgetRange,
    source: 'Enquiry Link',
    status: 'New',
    nextFollowUpDate: data.preferredDate,
    notes: data.preferredTime ? `Preferred meeting time: ${data.preferredTime}` : undefined,
    tags: [enquiryType, ...(link.label ? [`Link: ${link.label}`] : [])],
    createdBy: link.createdBy,
    statusHistory: [{ status: 'New', changedAt: new Date(), changedBy: link.createdBy }],
  });

  await EnquirySubmission.create({
    link: link._id,
    lead: lead._id,
    enquiryType,
    fullName: data.fullName,
    email,
    phone,
    company: data.company,
    serviceType: data.serviceType,
    preferredDate: data.preferredDate,
    preferredTime: data.preferredTime,
    message: data.message,
    emailVerified,
    phoneVerified,
    ip: req.ip,
    userAgent: req.headers['user-agent'],
  });

  await Promise.all([
    Activity.create({
      activityId: await nextId('ACT'),
      type: 'Note',
      lead: lead._id,
      summary: `Enquiry received via ${link.label || 'Enquiry Link'} (${enquiryType})`,
    }),
    EnquiryVerification.updateMany(
      { _id: { $in: consumedVerificationIds } },
      { $set: { consumedAt: new Date() }, $unset: { verificationHash: '' } },
    ),
  ]);

  link.submissionCount += 1;
  link.lastAccessedAt = new Date();
  await link.save({ validateBeforeSave: false });

  queueSync('Leads', lead.toObject());
  await recordAudit({ entity: 'Lead', entityId: lead.leadId, action: 'create', req, actorName: data.fullName });
  await recordAudit({ entity: 'EnquiryLink', entityId: String(link._id), action: 'portal', req, actorName: data.fullName });
  created(res, { id: String(lead._id), leadId: lead.leadId }, 'Thank you. Your enquiry has been submitted.');

  notifyAdmins({
    type: 'New Lead',
    title: 'New enquiry submitted',
    message: `${data.fullName}${data.company ? ` from ${data.company}` : ''} submitted a ${enquiryType} enquiry via ${link.label || 'an enquiry link'}.`,
    entity: 'Lead',
    entityId: String(lead._id),
    link: `/app/leads/${lead._id}`,
    settingKey: 'newLead',
  }).catch((error) => logger.error('Failed to dispatch enquiry notification', { error: String(error), leadId: lead.leadId }));
}));
