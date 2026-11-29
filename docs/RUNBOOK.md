# TeamRefine CRM Runbook

All commands below run from the repository root with Node.js 20. Copy `apps/server/.env.example` to `apps/server/.env` and `apps/web/.env.example` to `apps/web/.env` before operating locally. Never commit `.env` files.

## Backups

- `npm run backup` runs `mongodump` against `MONGODB_URI` and writes to `BACKUP_DIR` (default: `backups/` relative to the server workspace, i.e. `apps/server/backups/`) in a timestamped `backup-*` directory.
- Retention defaults to `BACKUP_RETENTION_DAYS` (7). Override per run: `npm run backup -- --retention-days=14`.
- Verify a backup by checking that the timestamped directory contains a `adminuser`, `lead`, `client`, and other collection folders with `.bson` files before rotating old backups.
- `MONGODUMP_BIN` can point to a non-PATH `mongodump` binary. Credentials in `MONGODB_URI` are never printed by the script.

## Restore

- Preview without changing data: `npm run restore -- --from=backups/backup-2026-01-01T00-00-00-000Z --dry-run`. Paths are resolved from `apps/server` when launched via npm workspaces; use an absolute path if needed. If `--from` is omitted, the newest `backup-*` directory in `BACKUP_DIR` is used.
- Restore requires an explicit token: `npm run restore -- --from=<backup-dir> --confirm=RESTORE`.
- Add `--drop` only when the restore must replace existing collections: `npm run restore -- --from=<backup-dir> --drop --confirm=RESTORE`.
- Put the API into maintenance mode or stop writes before a restoring run, then re-run `npm run migrate` if the backup predates the current migration set.
- `MONGORESTORE_BIN` can point to a non-PATH `mongorestore` binary. The printed command redacts URI credentials.

## Migrations

- Preview: `npm run migrate -- --dry-run`. This reads `schema_migrations` but applies nothing.
- Apply: `npm run migrate`. Applied migration IDs are stored in `schema_migrations` with `migrationId`, `name`, and `appliedAt`.
- Revert the last applied migration: `npm run migrate -- --down`.
- Migration definitions are the ordered `migrations` array in `apps/server/src/migrations/index.ts`; the first migration creates named baseline indexes on Lead, Client, Project, Task, Payment, Invoice, and TimeLog (skipped when a model is unavailable).
- Take a backup before applying migrations in production. Reverting an index migration drops only the `mig_*` indexes it created.

## Monitoring

- `GET /health` returns basic db status and uptime.
- `GET /health/detailed` returns db status, uptime, `process.memoryUsage()`, in-memory request counters (total, by method, by status class), and a timestamp. It returns HTTP 503 when MongoDB is not connected.
- The detailed route is public by default. Set `MONITORING_TOKEN` and send `x-monitoring-token: <token>` to require a token; also restrict the path at the reverse proxy/load balancer in production.
- Counters are process-local and reset on restart. Aggregate externally for long-term metrics.

## MFA operations

- Enrollment: authenticated `POST /api/auth/mfa/setup` returns a Base32 secret and `otpauth://` URI; `POST /api/auth/mfa/activate` with `{ "code": "123456" }` enables it.
- Login for MFA users returns `{ mfaRequired: true, mfaToken, user }`. Complete with public `POST /api/auth/mfa/verify` using `{ mfaToken, code }`. The five-minute `mfaToken` is rejected by all normal `protect()` endpoints.
- Disable with authenticated `POST /api/auth/mfa/disable` and a current valid code. All MFA actions write audit logs.
- If an authenticator is lost, an administrator can clear `mfaEnabled`, `mfaSecret`, and `mfaPendingSecret` for that user in MongoDB, then have the user re-enroll. Record the intervention in the audit trail.

## CI/CD

`.github/workflows/ci.yml` runs on Node 20 with a clean `npm ci` (no local Rollup patch), then `npm run build:shared`, `npm run typecheck`, `npm run lint`, and `npm run build`.
