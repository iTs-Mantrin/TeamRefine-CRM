# Deployment

## Architecture

```
Browser ──> Vercel/Netlify (React SPA) ──> Render/Railway/VPS (Express API) ──> MongoDB Atlas
                                                ├── Google Sheets API
                                                └── SMTP / Resend
```

The backend must be reachable over HTTPS. The client portal URL in emails and copied links is `PORTAL_BASE_URL/<token>`.

## 1. MongoDB Atlas

1. Create a production cluster (M10+ recommended).
2. Create a dedicated database user with read/write on the CRM database.
3. Restrict Network Access to the backend's egress IP(s). If the backend is on a dynamic VPS, use a static IP.
4. Enable backups/PITR for production.
5. Use the SRV URI as `MONGODB_URI`.

No schema migration step is needed; Mongoose creates indexes at startup/first use.

## 2. Backend (Render example)

1. Create a **Web Service** from this repository.
   - Root directory: `apps/server`
   - Build command: `cd ../.. && npm install && npm run build:shared && npm run build -w @teamrefine/server`
   - Start command: `npm run start -w @teamrefine/server` (run from repository root) or `node dist/server.js` from `apps/server`
2. Set environment variables from `apps/server/.env.example` with production values.
3. Add a persistent disk and set `UPLOAD_DIR` to a path on it. Documents and generated PDFs are stored on disk; without a persistent volume they disappear on redeploy. For multiple instances, replace local storage with object storage (S3/R2) in `middleware/upload.ts` and the download handlers.
4. Health check path: `/health`. Production requires `MONITORING_TOKEN`; send it in the `x-monitoring-token` header from the platform probe. `/health` now returns HTTP 503 when MongoDB is disconnected.
5. Set `NODE_ENV=production`, `CLIENT_URL=https://<your-web-domain>`, `PORTAL_BASE_URL=https://<your-web-domain>/portal`.

Railway/VPS follow the same commands. On a VPS, terminate TLS with nginx/Caddy and proxy `/api` to the Node process. Never expose MongoDB directly.

### Email delivery on Render

Render **free web services block outbound SMTP on ports 25, 465 and 587** (port 25 is blocked on every plan). A Gmail/SMTP setup therefore hangs and times out in production even though it works locally. Enable OTP email in one of two ways:

- Use an HTTPS email provider: set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and a verified `EMAIL_FROM`. Resend sends over port 443, which is not blocked.
- Or run on a paid instance type, which allows SMTP on ports `465`/`587` (never `25`).

`services/email.ts` uses short connection/socket timeouts so a blocked SMTP port fails in seconds instead of hanging for ~2 minutes.

### WhatsApp OTP delivery

Meta only delivers free-form text messages inside an open 24-hour customer-service window. To reliably deliver OTPs to new visitors, create an **Authentication** (or utility) message template with the code as a body parameter in WhatsApp Business Manager, then set:

- `WHATSAPP_OTP_TEMPLATE` — the approved template name
- `WHATSAPP_OTP_TEMPLATE_LANG` — the template language code (for example `en_US`)
- `WHATSAPP_OTP_TEMPLATE_BUTTON` — `true` if the template has a "Copy code" / URL button that also needs the code parameter

When `WHATSAPP_OTP_TEMPLATE` is set the app sends a template message; otherwise it falls back to a plain-text message.

### Production environment checklist

| Variable | Example |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `5000` |
| `CLIENT_URL` | `https://crm.teamrefinesolutions.com` |
| `MONGODB_URI` | `mongodb+srv://user:pass@cluster.mongodb.net/teamrefine_crm` |
| `JWT_SECRET` | 48-byte hex |
| `JWT_REFRESH_SECRET` | different 48-byte hex |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | used once by seed, then remove/rotate |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_PRIVATE_KEY` | service account JSON credentials |
| `GOOGLE_SPREADSHEET_ID` | optional; created automatically if blank |
| `EMAIL_PROVIDER` | `smtp` or `resend` |
| `PORTAL_BASE_URL` | `https://crm.teamrefinesolutions.com/portal` |
| `UPLOAD_DIR` | persistent disk path |

`GOOGLE_PRIVATE_KEY` normally contains newlines; paste it as a single line with `\n` escapes or quote it correctly in the host's env editor.

## 3. Frontend (Vercel example)

- Framework preset: Vite
- Root directory: `apps/web`
- Build command: `cd ../.. && npm run build:shared && npm run build -w @teamrefine/web`
- Output directory: `apps/web/dist` (or `dist` relative to root directory)
- Environment: `VITE_API_URL=https://<api-domain>/api`

On Netlify use the same build command and publish `apps/web/dist`. Add a redirect rule so client-side routes fall back to `index.html`:

```
/*  /index.html  200
```

Vercel needs a similar rewrite in `vercel.json`:

```json
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
```

Do not put API URLs containing secrets in `VITE_*` variables — everything prefixed `VITE_` is public.

## 4. CORS and cookies

The API allows `CLIENT_URL` and `PORTAL_BASE_URL`. Both must match the deployed domains exactly (scheme included). Auth uses Bearer tokens and httpOnly cookies; cookies require `Secure` in production, which the app sets automatically when `NODE_ENV=production`. Because the SPA and API are normally on different domains (for example Netlify + Render), the cookies are issued with `SameSite=None; Secure` in production so the browser sends them on cross-site API calls. If you instead proxy `/api` through the web host so both share one origin, the cookies still work.

## 5. First production boot

```bash
npm run seed          # from a trusted network; prints raw demo portal URLs once
npm run seed:clear    # when you are ready to remove DEMO records
```

Then:

1. Change the Super Admin password.
2. Remove or disable demo portal links.
3. Verify `/health`, login, a lead create, a project create, one portal link and Google Sheets status.
4. Configure backups and log retention.

## 6. Operational notes

- Audit logs are retained in MongoDB (`auditlogs` collection) with actor, entity, previous and current values.
- Rate limits are in-memory per process (`express-rate-limit`). For multiple backend instances, back them with Redis to share counters.
- Scheduled/recurring jobs are not included; sync is triggered by writes and manual resync from **Integrations**.
- `npm audit` reports vulnerabilities in development tooling and multer 1.x. Review before internet exposure; upgrade multer to 2.x after checking `middleware/upload.ts` compatibility.
