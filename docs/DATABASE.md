# Database

MongoDB is the **source of truth**. Google Sheets is a read-only mirror for reporting; nothing is ever read back from Sheets into MongoDB.

## Collections

| Model / collection | Purpose | Key relationships |
| --- | --- | --- |
| `AdminUser` | Admin users, roles, permissions, login security | referenced by `createdBy`, `updatedBy`, `performedBy`, `author` |
| `Lead` | Full lead pipeline fields, tags, notes, conversion links | `assignedTo`, `convertedToClient` → Client, `sourceLead` reverse |
| `Client` | Client profile, status, aggregated stats | `sourceLead` → Lead |
| `Project` | 11 types, 12 statuses, dates, budget, progress, team | `client` → Client, `manager`/`assignedTeam` → AdminUser, `quotation`, `portalAccess` |
| `Task` | Internal and client-visible tasks | `project` → Project, `assignedTo` → AdminUser |
| `Milestone` | Default + custom milestones, approvals | `project` → Project |
| `FollowUp` | Calls/meetings/emails/WhatsApp follow-ups | `lead` → Lead, `client` → Client, `assignedTo` → AdminUser |
| `Quotation` | Line items, subtotal/discount/tax/total, statuses, PDF | `client` → Client, `project` → Project |
| `Payment` | Amounts, methods, confirmations, receipts | `client` → Client, `project` → Project, `quotation` → Quotation |
| `Activity` | Communication history timeline | `lead`, `client`, `project`, `performedBy` |
| `ProjectUpdate` | Internal or client-visible project updates | `project`, `author` |
| `Document` | Uploaded files / links with visibility | `client`, `project`, `uploadedBy` |
| `Notification` | Admin and client notifications | `recipient` → AdminUser, `portalAccess` → PortalAccess |
| `PortalAccess` | Hashed portal tokens, expiry, sections, stats | `project`, `client` |
| `PortalInteraction` | Feedback, messages, questions, revision requests | `portalAccess`, `project`, `client`, `milestone` |
| `EnquiryLink` | Shareable public enquiry links; stores only hashed tokens, usage stats, revocation | `createdBy` → AdminUser |
| `EnquiryVerification` | Email/phone OTP hashes, attempts, verified state and short-lived verification tokens | `link` → EnquiryLink |
| `EnquirySubmission` | Public enquiry form submissions with verification flags | `link` → EnquiryLink, `lead` → Lead |
| `Setting` | Company defaults, prefixes, notification and portal settings | single document with `key: 'main'` |
| `SyncLog` | Per-sheet sync outcome, timings and errors | — |
| `AuditLog` | Who changed what, before/after values, IP, user agent | `actor` → AdminUser |
| `counters` | Atomic ID sequence per prefix/year | — |

## Shared base schema

Every business model except `Setting`, `SyncLog` and `AuditLog` uses `basePlugin` (`models/base.ts`), which adds:

- `isDemo: Boolean` (indexed) — marks seeded demo data
- `createdBy`, `updatedBy` → `AdminUser`
- `deletedAt: Date | null` — soft delete
- index on `{ deletedAt: 1, createdAt: -1 }`

All use `timestamps: true` and a `toJSON` transform that exposes `id` and hides `_id`/`__v`.

Queries deliberately filter `deletedAt: null`. Files are not physically deleted when a document is soft-deleted.

## Indexes

Indexes are declared on the schemas (unique IDs, token hash, status, source, dates, foreign keys and text-ish regex fields). Important ones:

- `PortalAccess.tokenHash` — unique
- `PortalAccess.{client,project}` — scoped lookup
- `AdminUser.email` — unique
- `Setting.key` — unique
- `AuditLog.{entity, entityId, createdAt}`
- `SyncLog.{sheet, status, recordId}`
- Base `{deletedAt, createdAt}` on all business collections

For production-scale regex search, add Atlas Search indexes on lead/client/project text fields; current global search uses escaped regex with limits of 8 results per entity.

## Identifiers

`utils/idGenerator.ts` uses an atomic MongoDB `findOneAndUpdate` counter per prefix and year:

```
LEAD-2026-0001  CLIENT-2026-0001  PROJ-2026-0001  TASK-2026-0001
MS-2026-0001    FU-2026-0001     QUO-2026-0001  PAY-2026-0001
```

Prefixes are configurable in **Settings**. IDs are stable business identifiers and are what get upserted into Google Sheets — never row numbers.

## Financial rules

- `Payment.confirmed` defaults to `false`. Recording a payment does **not** mark money received.
- Only `POST /api/payments/:id/confirm` flips `confirmed` to `true` and recomputes project/client totals.
- `services/finance.ts` recomputes `amountPaid` and `pendingAmount` from confirmed payments only.
- An accepted quotation's total overrides the project budget when computing outstanding amounts.
- `recomputeClientStats` aggregates non-archived project budgets and confirmed payments.

## Demo data and removal

Seeded records carry `isDemo: true` and are labelled `DEMO` in the UI. Remove them with:

```bash
npm run seed:clear
```

That command iterates the demo-aware models and calls `deleteMany({ isDemo: true })`. It does not touch real records. Raw demo portal tokens are printed only during `npm run seed`; after `seed:clear` those links stop working.

## Backups

Use Atlas backup/PITR. If you must restore manually, restore MongoDB only — Google Sheets can be rebuilt with **Integrations → Full resync**.
