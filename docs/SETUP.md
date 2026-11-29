# Local setup

## Prerequisites

- Node.js 20 or newer, npm 10+
- MongoDB Atlas cluster (recommended) or local MongoDB 6+
- Optional: Google Cloud service account for Sheets sync, SMTP/Resend account for email

## 1. Install

```bash
cd C:\Users\manis\OneDrive\Desktop\CRM
npm install
```

## 2. MongoDB

Create a free Atlas cluster, create a database user, allow your IP (or `0.0.0.0/0` only for testing), and copy the SRV connection string. The app creates collections and indexes automatically on first write. No migrations are required.

## 3. Environment

```bash
cp apps/server/.env.example apps/server/.env
```

Edit `apps/server/.env`:

| Variable | Required | Notes |
| --- | --- | --- |
| `PORT` | no | Default `5000` |
| `NODE_ENV` | no | `development` or `production` |
| `CLIENT_URL` | yes | `http://localhost:5173` locally; used for CORS and reset links |
| `MONGODB_URI` | yes | Atlas SRV URI including database name |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | yes | Long random strings, different from each other |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | no | `8h`, `7d` |
| `BCRYPT_ROUNDS` | no | `12` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | seed only | Super Admin created by `npm run seed` |
| `GOOGLE_*` | optional | See [GOOGLE-SHEETS.md](GOOGLE-SHEETS.md) |
| `EMAIL_PROVIDER` | no | `smtp`, `resend` or `none` |
| `SMTP_*`, `RESEND_API_KEY`, `EMAIL_FROM` | optional | Required only if provider selected |
| `PORTAL_BASE_URL` | yes | `http://localhost:5173/portal` locally |
| `PORTAL_TOKEN_BYTES` | no | `32` (256-bit tokens) |
| `ENQUIRY_BASE_URL` | no | `http://localhost:5173/enquiry` locally; prefix of the public enquiry URLs |
| `OTP_LENGTH`, `OTP_TTL_MINUTES`, `OTP_VERIFICATION_TTL_MINUTES`, `OTP_MAX_ATTEMPTS` | no | `6`, `10`, `30`, `5` |
| `WHATSAPP_ENABLED`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION` | optional | Meta Cloud API for real-time WhatsApp phone OTP text messages |
| `UPLOAD_DIR` | no | Defaults to `uploads/` relative to server process |

Frontend env is optional: `cp apps/web/.env.example apps/web/.env`; `VITE_API_URL=/api` uses the Vite proxy.

### Enquiry link + OTP setup

1. Set `ENQUIRY_BASE_URL` to the public web origin followed by `/enquiry` (`http://localhost:5173/enquiry` locally). Go to **Leads → Enquiry Links → New link**, generate a link and copy the URL shown once. Disable, regenerate or remove links from the same page; submissions appear as Leads with source `Enquiry Link`.

2. **Email verification** — configure the existing mailer in `apps/server/.env`:
   - SMTP: `EMAIL_PROVIDER=smtp`, then `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`.
   - Resend: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`.
    The server sends `{code} is your {company} verification code...` to the visitor using `services/email.ts`. SMTP requires `SMTP_HOST`, `SMTP_USER` and `SMTP_PASSWORD`; for Gmail use `smtp.gmail.com`, port `465`, `SMTP_SECURE=true` and a Gmail app password. OTPs are never returned to the browser.

3. **Phone verification via Meta Cloud API WhatsApp**:
    1. Create or use a Meta business app in [Meta for Developers](https://developers.facebook.com/apps/).
    2. Add the **WhatsApp** product to the app and use an approved business phone number, or add a test number for development.
    3. In **WhatsApp → API Setup**, copy the **Phone number ID** into `WHATSAPP_PHONE_NUMBER_ID`.
    4. Create a temporary access token for initial testing, or set up a System User token with `whatsapp_business_messaging` permission for production. Put the token in `WHATSAPP_ACCESS_TOKEN` in `apps/server/.env` only. Treat the token as a secret and rotate it if it is ever pasted into chat, a ticket, or source control.
    5. Set `WHATSAPP_ENABLED=true`, keep `WHATSAPP_API_VERSION=v25.0` unless Meta requires another version, and restart the server. The app POSTs this plain-text payload to `https://graph.facebook.com/<version>/<phone-number-id>/messages` with the bearer token header: `{"messaging_product":"whatsapp","to":"<number>","type":"text","text":{"body":"Your <company> verification code is <code>..."}}`.
    6. Verify that the public form metadata reports `whatsappDelivery: true` and send a phone OTP. A successful Meta response includes `messages[0].id`; failures return a clear API error. Meta permits free-form text only inside its 24-hour customer service window, so messages outside that window may be rejected unless an approved template is used.

4. Tune `OTP_LENGTH`, `OTP_TTL_MINUTES`, `OTP_VERIFICATION_TTL_MINUTES` and `OTP_MAX_ATTEMPTS` as needed. Codes are single-use, attempts are capped, resends are throttled to one per minute, and all public enquiry endpoints share `enquiryLimiter` (30 requests / 15 minutes).

5. In production configure both email and WhatsApp providers; otherwise OTP delivery fails with a clear API error instead of a development code.

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## 4. Seed

```bash
npm run seed
```

This creates the Super Admin, one demo team member, settings and clearly labelled demo data. It prints raw demo portal URLs **once** — copy them immediately. All seeded records have `isDemo: true`.

If you re-run it, existing demo records are cleared first.

## 5. Run

```bash
npm run dev
```

- Web: `http://localhost:5173`
- API: `http://localhost:5000/api`
- Health: `http://localhost:5000/health`

Log in with the seed admin credentials. Change the password immediately in production (`POST /api/auth/change-password` or the profile menu if wired).

## 6. Verify

```bash
npm run typecheck
npm run lint
npm run build
```

## Common first actions

1. **Settings** — confirm company name, timezone `Asia/Kolkata`, currency `INR`/`₹`, ID prefixes and notification rules.
2. **Team** — add members and set their permission matrix.
3. **Portal Access** — generate a link for a project, copy it, test it in a private browser window.
4. **Integrations** — connect Google Sheets and email when credentials are ready.

## Troubleshooting

### Vite blocked by Windows Application Control

Symptoms: `npm run dev:web` or `npm run build -w @teamrefine/web` fails with `An Application Control policy has blocked this file` mentioning `rollup-win32-x64-msvc.node`.

Workaround (local machine only):

```bash
npm install -D @rollup/wasm-node
```

Then edit `node_modules/rollup/dist/native.js` and replace the native require with:

```js
const nativeModule = require('@rollup/wasm-node/dist/native.js');
```

Re-run the build. Because `node_modules` is not committed, this must be repeated after a clean install on such a machine. On unrestricted machines no action is needed.

### Cannot connect to MongoDB

- Check `MONGODB_URI` includes the database name and correct credentials.
- Check Atlas Network Access includes your public IP.
- Check `GET /health`; `status` is `degraded` and `db.connected` is `false` until MongoDB connects.

### Login returns "Invalid email or password"

- Confirm the seed script ran and `SEED_ADMIN_EMAIL` matches exactly.
- After five failures the account locks for 15 minutes; wait or clear `lockedUntil` in MongoDB.

### Portal link says invalid or expired

- Links are single-use in the sense that only the current hash is valid; regenerating or revoking invalidates prior links.
- Check `expiresAt`, `isActive` and that the project is not archived.
- The raw token is only returned when the link is created/regenerated. Generate a new one if lost.

### Port already in use

Change `PORT` in `apps/server/.env` and update the Vite proxy target in `apps/web/vite.config.ts` accordingly.
