# REST API

Base URL: `/api`. Health: `GET /health` and `GET /health/detailed` (send `x-monitoring-token` when `MONITORING_TOKEN` is configured; required in production). Both return HTTP 503 when MongoDB is disconnected.

## Response format

```json
{ "success": true, "data": { }, "message": "Optional message" }
```

List endpoints: `data` is `{ "data": [ ... ], "pagination": { "page": 1, "limit": 10, "total": 42, "pages": 5 } }`.

Errors: `{ "success": false, "error": { "code": "FORBIDDEN", "message": "..." } }` with the matching HTTP status.

Common query parameters for lists: `page`, `limit`, `search`, `sort`, `order` plus module filters (`status`, `source`, `priority`, `client`, `project`, `from`, `to`, `view`).

Frontend-compatible request aliases are normalized before validation. Global aliases: `clientId→client`, `projectId→project`, `leadId→lead`, `assigneeId→assignedTo`, `managerId→manager`, `quotationId→quotation`, `sections→allowedSections`, `companyEmail→email`, `reference→transactionRef`, `paidDate→date`, `validUntil→expiryDate`. Module aliases: leads/follow-ups `name→fullName`, `budget→budgetRange` (stringified), `requirements→description`, `title→notes`; projects `team→assignedTeam`, `dueDate→expectedDeadline`; quotations `rate→unitPrice` (line items), `taxRate→tax`, `notes→terms`; updates `visibleToClient→visibility`, `content→description`; activities `title→summary`, `description→outcome`; team `status→isActive`. Empty alias values are ignored.

## Authentication

Admin routes require `Authorization: Bearer <accessToken>` (or the httpOnly `accessToken` cookie) and the permission listed in parentheses. Super Admin has `*` and bypasses permission checks.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/auth/login` | public | `{email,password}` → `{user,accessToken,refreshToken}` |
| POST | `/auth/refresh` | public | `{refreshToken}` → new token pair |
| POST | `/auth/forgot-password` | public | Sends reset email; development returns `devToken` |
| POST | `/auth/reset-password` | public | `{token,password}` |
| GET | `/auth/me` | yes | Current user, including `mfaEnabled` |
| PATCH | `/auth/me` | yes | Multipart profile update: `name`, `email`, optional `phone`, `title`, `photo` (JPG/PNG/WEBP/GIF ≤ 2 MB) → updated user |
| POST | `/auth/logout` | yes | Clears cookie, logs audit |
| POST | `/auth/change-password` | yes | `{currentPassword,newPassword}` |
| POST | `/auth/mfa/setup` | yes | Create TOTP secret; returns `secret` and `otpauthUri` |
| POST | `/auth/mfa/activate` | yes | `{code}` enables MFA |
| POST | `/auth/mfa/verify` | public | `{mfaToken,code}` → normal token pair |
| POST | `/auth/mfa/disable` | yes | `{code}` disables MFA |

Failed logins lock the account for 15 minutes after five attempts. Login/logout are written to the audit log. For MFA-enabled users, `/auth/login` returns `{mfaRequired:true,mfaToken,user}`; use `/auth/mfa/verify` to complete sign-in.

## Overview and reporting

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/dashboard` | `reports.read` | Stats, charts, workflow queue, project health, workload and finance snapshot |
| GET | `/analytics/leads` | `reports.read` | Lead trends by source/status (`from`,`to`) |
| GET | `/analytics/projects` | `reports.read` | Project status/type/budget (`from`,`to`) |
| GET | `/analytics/financial` | `reports.read` | Collected/pending/contract totals (`from`,`to`) |
| GET | `/analytics-advanced/conversion-funnel` | `reports.read` | Lead conversion stages and drop-off |
| GET | `/analytics-advanced/revenue-forecast` | `reports.read` | Forecast vs actual revenue |
| GET | `/analytics-advanced/project-health` | `reports.read` | Health scores for active projects |
| GET | `/analytics-advanced/client-lifetime-value` | `reports.read` | CLV by client |
| GET | `/analytics-advanced/team-performance` | `reports.read` | Task/time-log performance by member |
| GET | `/analytics-advanced/sla` | `reports.read` | SLA compliance and breach summary |
| GET | `/search?q=` | `leads.read` | Global search across eight entities; `data` is `{query,results,total}`, where `results` groups arrays by entity and every result has a `type` tag |
| GET | `/audit-logs` | `settings.read` | Audit trail with filters and pagination |

## Leads

| Method | Path | Description |
| --- | --- | --- |
| GET | `/leads` | List, filter, sort, paginate |
| GET | `/leads/pipeline` | Kanban columns by status |
| GET | `/leads/export` | CSV download |
| POST | `/leads/import` | CSV upload (field `file`), max 500 rows |
| GET | `/leads/:id` | Detail with activities and follow-ups |
| POST | `/leads` | Create |
| PUT | `/leads/:id` | Update |
| DELETE | `/leads/:id` | Soft delete |
| POST | `/leads/:id/notes` | Add communication note |
| POST | `/leads/:id/followups` | Schedule follow-up |
| POST | `/leads/:id/convert` | Convert to client, preserving history |
| POST | `/leads/:id/convert-project` | Create project from lead (creates client if needed) |

## Enquiry links (admin)

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/enquiry-links` | `leads.read` | List labelled links with usage counts (token hashes and URLs are never returned) |
| POST | `/enquiry-links` | `leads.write` | `{label?,expiresAt?}` → `{link,token,url}` once — copy the URL now |
| GET | `/enquiry-links/:id/submissions` | `leads.read` | Submitted enquiry forms with basic lead details |
| PUT | `/enquiry-links/:id` | `leads.write` | Update `label`, `isActive`, `expiresAt` |
| POST | `/enquiry-links/:id/regenerate` | `leads.write` | New token/URL returned once; old link stops working |
| DELETE | `/enquiry-links/:id` | `leads.write` | Revoke link (existing leads are kept) |

## Public enquiry form

Browser route: `/enquiry/:token`. All endpoints are rate-limited and require only the link token in the path.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/enquiry/:token` | Form metadata: label, company name, enquiry types, OTP TTL, `emailDelivery`, `whatsappDelivery` |
| POST | `/enquiry/:token/otp/send` | `{channel:'email'|'phone', email?|phone?}`; real-time Gmail/email or Meta Cloud API WhatsApp text delivery; OTP is never returned in the response |
| POST | `/enquiry/:token/otp/verify` | `{channel, email?|phone?, code}` → short-lived `verificationToken` |
| POST | `/enquiry/:token/submit` | `{fullName,email,phone,company?,enquiryType,serviceType?,preferredDate?,preferredTime?,message?,budgetRange?,emailVerificationToken,phoneVerificationToken}` → created lead |

`enquiryType` is `App Development`, `Schedule Meeting` or `Other`; `preferredDate` is required for `Schedule Meeting`. Both contacts must be verified before submit. Each verified submission creates a new Lead with source `Enquiry Link`, plus an activity, audit entries and admin notification. Only SHA-256 hashes of link tokens and verification tokens are stored.

## Clients

`GET /clients`, `GET /clients/:id`, `POST /clients`, `PUT /clients/:id`, `DELETE /clients/:id`.
Create/update accepts `name` (required), `company`, `email` (required), `phone`, `whatsapp`, `status`, `gstin`, `website`, `address`, `city`, `country`, `postalCode`, `businessCategory`, `source`, `onboardedAt`, `tags`, `notes`.
The detail response includes projects, quotations, payments, documents, activities and portal links plus recomputed stats.

## Projects

| Method | Path | Description |
| --- | --- | --- |
| GET | `/projects`, `GET /projects/:id` | List / full detail with related records |
| POST | `/projects` | Create |
| PUT | `/projects/:id` | Update (status change logs activity and notifies portal) |
| PUT | `/projects/:id/progress` | Progress, auto-complete at 100 |
| POST | `/projects/:id/archive` | `{archived:true|false}` |
| POST | `/projects/:id/duplicate` | Copy project without portal access |
| POST | `/projects/:id/milestones/generate` | Create the 10 default milestones |
| POST | `/projects/:id/updates` | Post internal or client-visible update |
| DELETE | `/projects/:id` | Soft delete |

## Delivery

| Module | Endpoints |
| --- | --- |
| Tasks | `GET/POST /tasks`, `GET/PUT/DELETE /tasks/:id`; `view=overdue`, filters by project/assignee/status/priority/clientVisible; create/update accepts optional `estimatedHours` |
| Milestones | `GET/POST /milestones`, `PUT/DELETE /milestones/:id` |
| Follow-ups | `GET/POST /followups`, `PUT/DELETE /followups/:id`, `POST /followups/:id/complete`; `view=today\|upcoming\|overdue`. |
| Updates | `GET/POST /updates`, `PUT/DELETE /updates/:id` |
| Activities | `GET/POST /activities`, `DELETE /activities/:id` |

## Finance

| Method | Path | Description |
| --- | --- | --- |
| GET | `/quotations`, `GET /quotations/:id`, `GET /quotations/:id/pdf` | List, detail, PDF download |
| POST | `/quotations` | Create with line items and computed totals; accepts optional `title` and `lead` |
| PUT | `/quotations/:id` | Update and recompute totals; accepts optional `title` and `lead` |
| POST | `/quotations/:id/status` | Draft/Sent/Viewed/Accepted/Rejected/Expired |
| POST | `/quotations/:id/convert` | Accepted quotation → project |
| DELETE | `/quotations/:id` | Soft delete |
| GET | `/payments`, `GET /payments/:id`, `GET /payments/:id/receipt` | List, detail, receipt PDF |
| POST | `/payments` | Record payment — always `confirmed:false` |
| PUT | `/payments/:id` | Edit; resets confirmation |
| POST | `/payments/:id/confirm` | Admin confirmation; only now counts as received |
| DELETE | `/payments/:id` | Soft delete and recompute totals |

## Documents and notifications

- `GET/POST /documents`, `PUT /documents/:id`, `GET /documents/:id/download`, `DELETE /documents/:id`
- Upload is multipart with field `file`; visibility is `Internal` or `Client Visible` (plus `externalUrl` links)
- `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`, `DELETE /notifications/:id`

## Portal access (admin)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/portal-access`, `GET /portal-access/:id` | List/detail without token hashes |
| POST | `/portal-access` | `{project,label?,expiresAt?,allowedSections?}` → `{portal,token,url}` once |
| POST | `/portal-access/:id/regenerate` | New token, old one invalid → `{token,url}` once |
| PUT | `/portal-access/:id` | Label, `isActive`, expiry, visible sections |
| POST | `/portal-access/:id/toggle` | `{isActive}` |
| DELETE | `/portal-access/:id` | Revoke |

## Client portal

The browser route is `/portal/:token`. Every API call uses `x-portal-token: <token>` (or an httpOnly `portalToken` cookie) against `/api/portal/*`. Tokens are never accepted from query strings.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/portal` | Overview, scoped to the link's project/client |
| GET | `/portal/projects` | Project overview |
| GET | `/portal/milestones` | Client-visible milestones |
| GET | `/portal/tasks` | Client-visible tasks; internal notes excluded |
| GET | `/portal/updates` | Client-visible updates |
| GET | `/portal/documents` | Client-visible documents |
| GET | `/portal/documents/:id/download` | Scoped secure download |
| GET | `/portal/quotations`, `/portal/payments` | Client's quotations and payment summary |
| GET | `/portal/notifications`, `/portal/interactions`, `/portal/team` | Portal-only data |
| POST | `/portal/notifications/read-all` | Mark read |
| POST | `/portal/feedback`, `/messages`, `/questions`, `/revision-requests` | Submit `{authorName,authorEmail?,subject?,message,milestone?}` |
| POST | `/portal/milestones/:id/approve` | Approve a visible milestone |

Portal routes are rate-limited and every query is scoped by `req.portal.projectId`/`clientId`.

## System

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/settings/public` | public | Branding for portal/login |
| GET/PUT | `/settings` | `settings.read` / `settings.write` | Company defaults, prefixes, notification/portal/theme settings |
| GET | `/team`, `GET /team/permissions` | `team.read` | Members and permission catalogue |
| POST | `/team` | `team.write` | Create member |
| PUT/DELETE | `/team/:id` | `team.write` | Update/deactivate |
| GET | `/integrations/google/status` | `integrations.read` | Sheets connection and logs |
| POST | `/integrations/google/sync` | `integrations.write` | Single lead or full sync |
| POST | `/integrations/google/resync` | `integrations.write` | Full resync |
| GET | `/integrations/email/status` | `integrations.read` | Email provider status |

`GET /settings` returns only editable settings: company/contact fields, currency, timezone, ID prefixes, notification and portal defaults, theme, safe workspace display fields (`name`, `plan`, `locale`, `onboardingComplete`) and read-only `emailConfigured`/`googleSheetsConfigured` flags. `PUT /settings` validates and saves only those fields, records a field-level audit diff and ignores billing, limits, feature flags and provider credentials. `companyEmail` is accepted as an alias of `email`.

Notification rules in `notificationSettings` control which in-app events are created; `notificationEmail` is the address used for outgoing notification email. `portalSettings` controls client portal permissions, and `defaultExpiryDays` sets the expiry on newly created portal links. `idPrefixes` are used by the ID generator, and changing `googleSpreadsheetId` invalidates the Sheets cache. Theme mode and accent are applied by the web app. Provider connections are managed through `/integration-providers` and `/integrations/*`, not through `/settings`.

## Project tracking

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/time-logs` | `timeLogs.read` | Paginated time logs with project/task/user/status/date filters |
| GET | `/time-logs/summary` | `timeLogs.read` | Project health and team workload |
| POST | `/time-logs` | `timeLogs.write` | Log time (`project`,`date`,`hours`,`description`, optional `task`,`user`,`billable`,`status`) |
| PUT | `/time-logs/:id` | `timeLogs.write` | Edit a time log |
| POST | `/time-logs/:id/approve` | `timeLogs.write` | Admin approval of submitted logs |
| DELETE | `/time-logs/:id` | `timeLogs.delete` | Soft delete |
| GET | `/change-requests` | `changeRequests.read` | Paginated change requests |
| GET | `/change-requests/:id` | `changeRequests.read` | Change request detail with timeline |
| POST | `/change-requests` | `changeRequests.write` | Create change request |
| PUT | `/change-requests/:id` | `changeRequests.write` | Edit change request |
| POST | `/change-requests/:id/decision` | `changeRequests.write` | Approve/reject with scope, cost and timeline impact |
| DELETE | `/change-requests/:id` | `changeRequests.write` | Soft delete |
| GET | `/project-tracking/health/:projectId` | `projects.read` | Health score, reasons and signals |
| GET | `/project-tracking/workload` | `projects.read` | Team workload and utilization |
| GET | `/project-tracking/timeline/:projectId` | `projects.read` | Unified project timeline of tasks, updates, logs and approvals |

## Invoicing and expenses

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/invoices`, `GET /invoices/:id` | `invoices.read` | List / detail |
| GET | `/invoices/:id/pdf` | `invoices.read` | Invoice PDF download |
| POST | `/invoices` | `invoices.write` | Create invoice with line items and computed totals |
| PUT | `/invoices/:id` | `invoices.write` | Edit and recompute totals |
| POST | `/invoices/:id/send` | `invoices.write` | Mark as sent |
| POST | `/invoices/:id/payment` | `invoices.write` | Record a payment against the invoice |
| DELETE | `/invoices`, `DELETE /invoices/:id` | `invoices.delete` | Bulk or single soft delete |
| GET | `/expenses`, `GET /expenses/:id` | `expenses.read` | List / detail |
| POST | `/expenses` | `expenses.write` | Record expense |
| PUT | `/expenses/:id` | `expenses.write` | Edit expense |
| POST | `/expenses/:id/approve` | `expenses.write` | Approve expense |
| DELETE | `/expenses`, `DELETE /expenses/:id` | `expenses.delete` | Bulk or single soft delete |
| GET | `/finance/gst` | `reports.read` | GST summary (`from`,`to`) |
| GET | `/finance/profit` | `reports.read` | Project profit, optionally `project`/`projectId` |
| GET | `/finance/aging` | `reports.read` | Receivables aging buckets |
| GET | `/finance/reminders` | `reports.read` | Upcoming and overdue payment reminders |

## Automation and providers

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/automation`, `GET /automation/:id` | `automation.read` | Rules / detail |
| POST | `/automation` | `automation.write` | Create rule with triggers, conditions and actions |
| PUT | `/automation/:id` | `automation.write` | Edit rule |
| POST | `/automation/:id/toggle` | `automation.write` | Enable/disable rule |
| DELETE | `/automation` | `automation.write` | Bulk delete by `ids` |
| POST | `/automation/preview` | `automation.read` | Preview rules that match an event payload |
| POST | `/automation/lead-score` | `automation.read` | Score a lead payload |
| POST | `/automation/sla-alerts` | `automation.read` | Compute SLA breach warnings |
| POST | `/automation/stage-tasks` | `automation.write` | Generate stage-based tasks for an entity |
| GET | `/integration-providers` | `integrations.read` | Provider catalog and connection status |
| GET | `/integration-providers/config/schema` | `integrations.read` | Required environment/config keys by provider |
| GET | `/integration-providers/:provider` | `integrations.read` | Single provider status |
| POST | `/integration-providers/:provider/connect` | `integrations.write` | Store provider config (`config` or flat keys) |
| POST | `/integration-providers/:provider/disconnect` | `integrations.write` | Remove provider config |
| POST | `/integration-providers/:provider/sync` | `integrations.write` | Queue/execute a provider sync |

## Workspace and onboarding

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/workspace` | `workspaces.read` | Workspace profile, plan, flags, limits and usage |
| PUT | `/workspace` | `workspaces.write` | Update workspace, flags, limits and subscription |
| GET | `/workspace/usage` | `workspaces.read` | Live usage counters against plan limits |
| GET | `/workspace/onboarding` | `workspaces.read` | Onboarding checklist and progress |
| POST | `/workspace/onboarding/complete` | `workspaces.write` | Mark onboarding complete |
| GET | `/workspace/billing` | `billing.read` | Plan details |
| POST | `/workspace/billing/plan` | `billing.write` | `{plan}` selects Free/Starter/Growth/Scale |

## Enquiry links and public enquiry form

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/enquiry-links` | `leads.read` | List enquiry links |
| POST | `/enquiry-links` | `leads.write` | Create link; raw `token`/`url` shown once |
| GET | `/enquiry-links/:id/submissions` | `leads.read` | Submissions for a link |
| PUT | `/enquiry-links/:id` | `leads.write` | Edit label/expiry |
| POST | `/enquiry-links/:id/regenerate` | `leads.write` | Revoke old token and issue a new one |
| DELETE | `/enquiry-links/:id` | `leads.write` | Revoke link |
| GET | `/enquiry/:token` | public | Public form config (label, company, types, delivery availability) |
| POST | `/enquiry/:token/otp/send` | public | Send real-time email OTP or Meta WhatsApp text OTP; no code is returned |
| POST | `/enquiry/:token/otp/verify` | public | Verify OTP → `verificationToken` |
| POST | `/enquiry/:token/submit` | public | Create lead after both email and phone verification |

The browser route for the public form is `/enquiry/:token`. Enquiry endpoints are rate-limited.
