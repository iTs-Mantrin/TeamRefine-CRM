export const LEAD_SOURCES = ['LinkedIn', 'Facebook', 'Instagram', 'Website', 'WhatsApp', 'Referral', 'Email', 'Cold outreach', 'Enquiry Link', 'Other'] as const
export const ENQUIRY_TYPES = ['Website Development', 'Mobile App Development', 'Web Application', 'E-commerce Website', 'UI/UX Design', 'Website Redesign', 'Custom Software', 'Maintenance', 'Other'] as const
export const OTP_CHANNELS = ['email', 'phone'] as const
export const LEAD_STATUSES = ['New', 'Contacted', 'Responded', 'Meeting Scheduled', 'Requirement Received', 'Proposal Sent', 'Negotiation', 'Won', 'Lost', 'Follow-up'] as const
export const LEAD_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const
export const CLIENT_STATUSES = ['Active', 'Inactive', 'Prospect', 'Completed', 'Archived'] as const
export const PROJECT_TYPES = ['Website Development', 'Mobile App Development', 'Android App', 'iOS App', 'Web Application', 'E-commerce Website', 'UI/UX Design', 'Website Redesign', 'Custom Software', 'Maintenance', 'Other'] as const
export const PROJECT_STATUSES = ['Inquiry', 'Planning', 'Requirements', 'Design', 'Development', 'Testing', 'Client Review', 'Revision', 'Deployment', 'Completed', 'On Hold', 'Cancelled'] as const
export const PROJECT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const
export const TASK_STATUSES = ['To Do', 'In Progress', 'Review', 'Completed', 'Blocked'] as const
export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const
export const MILESTONE_STATUSES = ['Pending', 'In Progress', 'Completed', 'Approved', 'On Hold'] as const
export const QUOTATION_STATUSES = ['Draft', 'Sent', 'Viewed', 'Accepted', 'Rejected', 'Expired'] as const
export const PAYMENT_STATUSES = ['Pending', 'Partially Paid', 'Paid', 'Overdue'] as const
export const PAYMENT_METHODS = ['Bank Transfer', 'UPI', 'Credit Card', 'Debit Card', 'Cash', 'Cheque', 'Other'] as const
export const FOLLOWUP_TYPES = ['Phone call', 'WhatsApp', 'Email', 'LinkedIn message', 'Meeting', 'Other'] as const
export const FOLLOWUP_STATUSES = ['Pending', 'Completed', 'Rescheduled', 'Cancelled'] as const
export const NOTIFICATION_CATEGORIES = ['Leads', 'Follow-ups', 'Projects', 'Tasks', 'Milestones', 'Finance', 'Documents', 'Team', 'Reports', 'Automation', 'Integrations', 'Security', 'System'] as const
export const NOTIFICATION_PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'] as const
export const NOTIFICATION_LEVELS = ['all', 'important', 'off'] as const
export const NOTIFICATION_FREQUENCIES = ['instant', 'daily', 'weekly', 'off'] as const
export const ACTIVITY_TYPES = ['Call', 'Email', 'WhatsApp', 'LinkedIn', 'Meeting', 'Note', 'System'] as const
export const VISIBILITY = ['Internal', 'Client Visible'] as const

export {
  ROLES,
  FULL_ACCESS_ROLES,
  PROTECTED_ROLES,
  ROLE_DEFINITIONS,
  PERMISSION_MODULES,
  PERMISSION_ACTIONS,
  ACTION_LABELS,
  DATA_SCOPES,
  DATA_SCOPE_LABELS,
  ROLE_CATEGORIES,
  SENSITIVE_PERMISSIONS,
  PERMISSIONS,
  isFullAccessRole,
  hasPermission,
  hasAnyPermission,
  hasAllPermissions,
  effectiveDataScope,
} from '@teamrefine/shared'
export type { Permission, Role, DataScope, RoleDefinition } from '@teamrefine/shared'

export type LeadStatus = (typeof LEAD_STATUSES)[number]
export type LeadSource = (typeof LEAD_SOURCES)[number]
export type EnquiryType = (typeof ENQUIRY_TYPES)[number]
export type OtpChannel = (typeof OTP_CHANNELS)[number]
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export interface Pagination {
  page: number
  limit: number
  total: number
  pages: number
}

export interface Paginated<T> {
  data: T[]
  pagination: Pagination
}

export interface ApiEnvelope<T> {
  success: boolean
  data: T
  message?: string
  error?: { code: string; message: string; details?: unknown }
}

export interface QueryParams {
  page?: number
  limit?: number
  search?: string
  sort?: string
  order?: 'asc' | 'desc'
  [key: string]: string | number | boolean | undefined | null
}

export interface User {
  id: string
  name: string
  email: string
  role: string
  permissions: string[]
  avatar?: string
  phone?: string
  title?: string
  mfaEnabled?: boolean
  [key: string]: unknown
}

export interface Lead {
  id: string
  name?: string
  fullName?: string
  email?: string
  phone?: string
  company?: string
  designation?: string
  status: string
  source?: string
  priority?: string
  budget?: number
  value?: number
  assignedTo?: string | User
  createdBy?: string | User
  updatedBy?: string | User
  statusHistory?: { status: string; changedAt?: string; changedBy?: string | User }[]
  tags?: string[]
  notes?: string
  requirements?: string
  description?: string
  createdAt?: string
  updatedAt?: string
  [key: string]: unknown
}

export interface Client {
  id: string
  name: string
  email?: string
  phone?: string
  company?: string
  status?: string
  gstin?: string
  address?: string
  city?: string
  country?: string
  postalCode?: string
  website?: string
  source?: string
  notes?: string
  tags?: string[]
  createdAt?: string
  [key: string]: unknown
}

export interface Project {
  id: string
  name: string
  clientId?: string | Client
  client?: string | Client
  type?: string
  status?: string
  priority?: string
  description?: string
  startDate?: string
  dueDate?: string
  deadline?: string
  budget?: number
  value?: number
  progress?: number
  managerId?: string | User
  manager?: string | User
  team?: string[]
  tags?: string[]
  portal?: PortalAccess
  portalAccess?: PortalAccess
  createdAt?: string
  [key: string]: unknown
}

export interface PortalAccess {
  id?: string
  token?: string
  url?: string
  enabled?: boolean
  isActive?: boolean
  expiresAt?: string | null
  sections?: Record<string, boolean>
  allowMilestoneApproval?: boolean
  allowFeedback?: boolean
  allowMessages?: boolean
  allowDocumentDownload?: boolean
  [key: string]: unknown
}

export interface EnquiryLink {
  id: string
  label?: string
  description?: string
  enquiryType?: EnquiryType
  enquiryTypes?: EnquiryType[]
  token?: string
  url?: string
  isActive?: boolean
  expiresAt?: string | null
  revokedAt?: string | null
  submissionCount?: number
  lastAccessedAt?: string | null
  createdBy?: string | User
  createdAt?: string
  [key: string]: unknown
}

export interface EnquirySubmission {
  id: string
  link?: string
  lead?: string | DataRecord
  enquiryType: EnquiryType
  fullName: string
  email: string
  phone: string
  company?: string
  serviceType?: string
  preferredDate?: string | null
  preferredTime?: string
  message?: string
  emailVerified?: boolean
  phoneVerified?: boolean
  createdAt?: string
  [key: string]: unknown
}

export interface EnquiryFormMeta {
  label: string
  description?: string
  enquiryType?: EnquiryType
  companyName: string
  enquiryTypes: EnquiryType[]
  otpTtlMinutes: number
  emailDelivery: boolean
  whatsappDelivery: boolean
}

export interface OtpSendResult {
  channel: OtpChannel
  contact: string
  expiresAt: string
  delivered: boolean
}

export interface OtpVerifyResult {
  channel: OtpChannel
  verificationToken: string
  expiresAt: string
}

export interface Task {
  id: string
  title: string
  projectId?: string | Project
  project?: string | Project
  assigneeId?: string | User
  assignee?: string | User
  status?: string
  priority?: string
  description?: string
  dueDate?: string
  startDate?: string
  estimatedHours?: number
  tags?: string[]
  createdAt?: string
  [key: string]: unknown
}

export interface Milestone {
  id: string
  name: string
  title?: string
  projectId?: string | Project
  project?: string | Project
  status?: string
  description?: string
  dueDate?: string
  approvedAt?: string
  approvedBy?: string
  order?: number
  amount?: number
  createdAt?: string
  [key: string]: unknown
}

export interface FollowUp {
  id: string
  lead?: string | Lead
  client?: string | Client
  leadId?: string | Lead
  clientId?: string | Client
  title?: string
  type?: string
  status?: string
  notes?: string
  dueDate?: string
  scheduledAt?: string
  completedAt?: string
  assignedTo?: string | User
  createdAt?: string
  [key: string]: unknown
}

export interface QuotationItem {
  description: string
  quantity: number
  rate: number
  amount?: number
  [key: string]: unknown
}

export interface Quotation {
  id: string
  number?: string
  title?: string
  clientId?: string | Client
  client?: string | Client
  leadId?: string | Lead
  projectId?: string | Project
  status?: string
  items?: QuotationItem[]
  subtotal?: number
  discount?: number
  tax?: number
  taxRate?: number
  total?: number
  validUntil?: string
  notes?: string
  createdAt?: string
  [key: string]: unknown
}

export interface Payment {
  id: string
  number?: string
  clientId?: string | Client
  client?: string | Client
  projectId?: string | Project
  quotationId?: string | Quotation
  amount: number
  status?: string
  method?: string
  reference?: string
  dueDate?: string
  paidDate?: string
  notes?: string
  createdAt?: string
  [key: string]: unknown
}

export interface Activity {
  id: string
  type?: string
  summary?: string
  fromStatus?: string
  toStatus?: string
  outcome?: string
  nextAction?: string
  lead?: string | Lead
  client?: string | Client
  project?: string | Project
  performedBy?: string | User
  date?: string
  createdAt?: string
  [key: string]: unknown
}

export interface ProjectUpdate {
  id: string
  projectId?: string | Project
  title?: string
  content?: string
  message?: string
  progress?: number
  status?: string
  visibleToClient?: boolean
  attachments?: string[]
  createdAt?: string
  [key: string]: unknown
}

export interface DocumentRecord {
  id: string
  name: string
  fileName?: string
  mimeType?: string
  size?: number
  url?: string
  category?: string
  visibility?: string
  projectId?: string | Project
  clientId?: string | Client
  uploadedBy?: string | User
  createdAt?: string
  [key: string]: unknown
}

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number]
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number]
export type NotificationLevel = (typeof NOTIFICATION_LEVELS)[number]
export type NotificationFrequency = (typeof NOTIFICATION_FREQUENCIES)[number]

export interface NotificationPreference {
  inApp: NotificationLevel
  email: NotificationLevel
  frequency: NotificationFrequency
}

export interface Notification {
  id: string
  title: string
  message?: string
  type?: string
  category?: NotificationCategory
  priority?: NotificationPriority
  audience?: 'admin' | 'client'
  read?: boolean
  isRead?: boolean
  link?: string
  entity?: string
  entityId?: string
  emailSent?: boolean
  emailError?: string
  createdAt?: string
  [key: string]: unknown
}

export interface Settings {
  companyName?: string
  notificationEmail?: string
  logoUrl?: string | null
  email?: string | null
  phone?: string | null
  whatsapp?: string | null
  website?: string | null
  address?: string | null
  googleSpreadsheetId?: string | null
  currency?: string
  currencySymbol?: string
  timezone?: string
  idPrefixes?: Record<string, string>
  notificationSettings?: Record<string, boolean>
  portalSettings?: Record<string, boolean | number>
  theme?: { mode?: 'light' | 'dark' | 'system'; accent?: string }
  workspace?: { name?: string; plan?: string; seats?: number; locale?: string; onboardingComplete?: boolean }
  emailConfigured?: boolean
  googleSheetsConfigured?: boolean
  [key: string]: unknown
}

export interface AuditLog {
  id: string
  action?: string
  entity?: string
  entityId?: string
  userId?: string | User
  ip?: string
  changes?: unknown
  createdAt?: string
  [key: string]: unknown
}

export interface TeamMember extends User {
  status?: string
  createdAt?: string
}

export interface IntegrationStatus {
  connected?: boolean
  configured?: boolean
  emailConfigured?: boolean
  lastSyncAt?: string
  lastError?: string
  spreadsheetId?: string
  [key: string]: unknown
}

export interface PortalOverview {
  project?: Project
  progress?: number
  status?: string
  startDate?: string
  dueDate?: string
  manager?: User
  client?: Client
  [key: string]: unknown
}

export type DataRecord = Record<string, any>
