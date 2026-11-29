# Google Sheets integration

MongoDB is the source of truth. The Sheets integration mirrors CRM records into one master spreadsheet for reporting and auditing. Nothing is ever written back from Sheets to MongoDB.

## Master spreadsheet

Name: **TeamRefine CRM Database**

If `GOOGLE_SPREADSHEET_ID` is blank, the first sync creates the spreadsheet with all 11 tabs and stores its ID in `Setting.googleSpreadsheetId`. To use an existing spreadsheet, set `GOOGLE_SPREADSHEET_ID` explicitly.

Tabs (all created automatically, headers written on row 1):

`Leads`, `Clients`, `Projects`, `Tasks`, `Milestones`, `FollowUps`, `Quotations`, `Payments`, `Activities`, `ProjectUpdates`, `Documents`

The last five columns on every tab are `Demo`, `Created At`, `Updated At`, `Sync Status`, `Last Synced`. Demo rows are labelled `DEMO`.

## Setup

1. In Google Cloud, create/select a project and enable the **Google Sheets API**.
2. Create a **service account**, download its JSON key.
3. Copy `client_email` to `GOOGLE_SERVICE_ACCOUNT_EMAIL`.
4. Copy `private_key` to `GOOGLE_PRIVATE_KEY`. Replace real newlines with `\n` (literal backslash-n) or quote the value as required by your host.
5. Set `GOOGLE_SYNC_ENABLED=true`.
6. Optional: share an existing spreadsheet with the service account email as **Editor**, and set its ID in `GOOGLE_SPREADSHEET_ID`.
7. Restart the backend, then open **Integrations** in the CRM and check connection status.

No OAuth consent screen or user sign-in is required — this is server-to-server with a service account.

## How sync works

- Every mutating route calls `queueSync(sheet, record)` with the document from MongoDB.
- `queueSync` is fire-and-forget and serialised through a promise chain, so writes from different requests cannot interleave.
- `upsertRecord` finds the row by **business ID in column A** (`LEAD-2026-0001`, `CLIENT-2026-0001`, etc.). If found it updates that row; otherwise it appends. Row numbers are never used as identity.
- Each API call is retried up to three times with short backoff.
- Success and failure records are written to `SyncLog` with sheet, record ID, operation, error text, duration and trigger.
- `syncAll()` (full resync) waits for queued work, ensures all tabs exist, refreshes headers and upserts every non-deleted record for all 11 sheets.

The sync is backend-only. Credentials are never sent to the browser. The frontend only calls `/api/integrations/google/status|sync|resync`.

## Manual controls

| Action | Endpoint | Description |
| --- | --- | --- |
| Status | `GET /api/integrations/google/status` | Configured/enabled/connected, spreadsheet ID, per-sheet counts, last 20 logs |
| Sync one lead | `POST /api/integrations/google/sync` `{ "sheet":"Leads", "id":"<MongoId>" }` | Upserts a single lead |
| Sync all | `POST /api/integrations/google/sync` | Full resync |
| Resync all | `POST /api/integrations/google/resync` | Alias for full resync with audit entry |

The UI exposes these under **Integrations**. The status page also shows email provider configuration.

## Monitoring and recovery

- **Integrations → Google Sheets** shows `connected`, `lastSyncAt`, per-sheet CRM record counts and recent `SyncLog` entries.
- A failed upsert logs the Google error message and returns `false`; the queued chain continues so one bad record does not block others.
- To recover after an outage or manual spreadsheet edits, run **Full resync**. IDs make this idempotent.
- If `configured` is true but `connected` is false, check sharing permissions and that the spreadsheet ID is correct.
- If `enabled` is false, check `GOOGLE_SYNC_ENABLED=true` and that both credential variables are non-empty.

## Field coverage

Each sheet mirrors the full record fields defined in `services/sheets.ts`, including lead source/status/priority, complete project financials, client-visible flags, quotation line item summaries, payment confirmation state, document visibility and audit timestamps. Internal-only fields are present in the internal spreadsheet tabs — the spreadsheet is an **admin-only** artifact and must not be shared with clients.
