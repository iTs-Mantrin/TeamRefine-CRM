# Security

## Admin authentication and RBAC

- Email/password with bcrypt (12 rounds by default).
- JWT access token (8h) plus refresh token (7d) are set only as httpOnly cookies for the browser; tokens are no longer returned in JSON responses. Cookies are `Secure` in production and refresh requires the refresh cookie.
- Passwords: minimum 8 characters; reset tokens are SHA-256 hashed, expire in 30 minutes and are single-use.
- Five failed logins lock the account for 15 minutes.
- `Super Admin` has `*`. Team Members only receive explicitly configured permissions; `authorize(...)` is applied per route.
- Session expiry, inactive/deleted users and locked users are rejected on every request.
- Login/logout and all mutations are written to `AuditLog` with actor, IP, user agent and before/after values.

## Client portal isolation

- Tokens are 256-bit `crypto.randomBytes` values encoded base64url. Only `SHA-256(token)` is stored in `PortalAccess.tokenHash`.
- The raw token is returned only in the create/regenerate response and is displayed once. It is never returned by list/detail endpoints.
- Regeneration replaces the hash, instantly revoking the previous link. Revoke sets `isActive:false` and `revokedAt`.
- Optional expiry, enable/disable, per-section visibility and project archive checks are enforced on every request.
- Portal API accepts the token only in `x-portal-token` or an httpOnly cookie — never in a query string.
- Portal endpoints are separately rate-limited.
- Every read is scoped by the token's `projectId`/`clientId`:
  - tasks are `clientVisible:true` and projected without `internalNotes`
  - updates require `visibility:'Client Visible'`
  - documents require `visibility:'Client Visible'` and matching client/project
  - quotations/payments require the portal's client and project
- Portal users cannot call any admin route: no JWT is issued to them and admin routers require `protect`.
- Portal submissions (feedback, messages, questions, revision requests, milestone approval) create `PortalInteraction`/audit entries and notify admins.

## Data protection

- Helmet security headers, CORS restricted to `CLIENT_URL` and `PORTAL_BASE_URL`, JSON body limit, compression, no `x-powered-by`.
- Zod validation on all write bodies; regex inputs are escaped before use.
- Uploads are restricted by MIME type and size (25 MB), stored outside the public web root and served only through authenticated/authorised download endpoints. `GET /uploads` static files are not the secure path for private docs.
- Soft deletes keep audit history while hiding records from queries.
- No secrets are sent to the frontend; Google/SMTP/JWT credentials exist only in server env vars.
- Clients and roles/team management are scoped to the actor's workspace; records without a `workspaceId` are not visible until the `002-backfill-workspace-ids` migration assigns them to the default workspace.
- API keys, webhook endpoints, webhook deliveries and Google Sheets syncs are workspace-scoped; single-record Sheet syncs also honour the caller's data scope.

## Integrations and outbound webhooks

- Webhook URLs must use HTTPS in production (HTTP is only permitted outside production) and must not contain credentials.
- URLs are resolved at creation/update and before each delivery; loopback, private, link-local, multicast, metadata and unspecified IP ranges are rejected. Redirects are disabled.
- Deliveries have a 10 second timeout and a 64 KB response limit; oversized or slow responses are recorded as failures.
- Webhook signing secrets are encrypted with `WEBHOOK_ENCRYPTION_KEY` (separate from `JWT_SECRET`; the JWT fallback is development/test only).
- Enquiry OTP and verification hashes use `OTP_HMAC_KEY` (the `JWT_SECRET` fallback is development/test only).
- Google Sheets writes use `RAW` cell input so user-controlled text cannot be interpreted as a formula.

## Production configuration

`NODE_ENV=production` additionally requires non-placeholder `JWT_SECRET`/`JWT_REFRESH_SECRET`, non-default `MONGODB_URI`/`CLIENT_URL`, and non-empty `OTP_HMAC_KEY`, `WEBHOOK_ENCRYPTION_KEY` and `MONITORING_TOKEN`. Because private and loopback targets are blocked, local HTTP webhook receivers cannot be used in production.

## Financial integrity

- Recording a payment never marks it received (`confirmed:false`). Only an admin `POST /api/payments/:id/confirm` counts money as received.
- Editing a payment resets confirmation.
- Project/client totals are recomputed from confirmed payments only. Accepted quotation totals override budgets.
- Payment receipts and quotations are generated server-side as PDFs.

## Recommended production hardening

- Enforce HTTPS at the edge (`CLIENT_URL` is validated in production; set `PORTAL_BASE_URL` to an HTTPS URL).
- Use Redis-backed rate limiting if running more than one API instance.
- Move uploads to object storage with private buckets and short-lived signed URLs for multi-instance deployments.
- Restrict Atlas network access to backend IPs and enable PITR backups.
- Rotate JWT secrets and the seed admin password after deployment; remove seed credentials from the host env once seeding is done.
- Review `npm audit` before exposure; multer 1.x and some dev tooling have published advisories.
- Add log retention/alerting on `SyncLog` failures and failed login spikes.

## Reporting security issues

Do not attach raw portal links or credentials to issues. Replace tokens with `[redacted]` and describe the affected project ID instead.
