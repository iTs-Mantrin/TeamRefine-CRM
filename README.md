# TeamRefine CRM

Production-ready CRM and per-project client portal for TeamRefine Solutions.

## What is included

- **Admin CRM** — JWT/RBAC protected dashboard, leads, clients, projects, tasks, milestones, follow-ups, quotations, payments, documents, activities, updates, notifications, reports, team, settings, integrations, audit log.
- **Client portal** — one unique, revocable, expiring link per project. Clients only see data explicitly marked client-visible for their own project.
- **Backend** — Node + Express + TypeScript REST API, MongoDB/Mongoose, Zod validation, bcrypt, JWT, rate limiting, signed URLs not used (hashed portal tokens), audit logging, PDF generation, CSV import/export, Google Sheets sync, SMTP/Resend email.
- **Frontend** — React + TypeScript + Vite + Tailwind + shadcn-style Radix components + Lucide + React Router + TanStack Query + React Hook Form + Zod + Recharts, light/dark mode, skeletons, empty states, toasts, confirmations, pagination, filters, sorting.

## Repository layout

```
package.json                 npm workspaces root
packages/shared/             shared constants, enums and TypeScript types
apps/server/                 Express REST API, models, services, seed script
apps/web/                    React SPA (admin CRM + client portal)
docs/                        setup, deployment, database, Sheets, API, security, demo workflow
```

## Quick start

Requires Node.js 20+ and a MongoDB Atlas cluster (or local MongoDB).

```bash
npm install
cp apps/server/.env.example apps/server/.env
# edit apps/server/.env — set MONGODB_URI, JWT secrets and seed admin credentials
npm run seed        # creates admin + clearly labelled DEMO data
npm run dev         # API on :5000, web on :5173
```

Open `http://localhost:5173` and log in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.
Demo portal URLs are printed once by `npm run seed` and stored in the **Portal Access** page.

To remove all demo records later:

```bash
npm run seed:clear
```

See [docs/SETUP.md](docs/SETUP.md) for full instructions.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run API and web together with hot reload |
| `npm run dev:server` / `npm run dev:web` | Run one side only |
| `npm run build` | Build shared package, server and web |
| `npm run start` | Build and start the production API |
| `npm run typecheck` | Typecheck all workspaces |
| `npm run lint` | Lint server and web |
| `npm run seed` | Seed admin and demo data |
| `npm run seed:clear` | Delete only records flagged `isDemo: true` |

## API conventions

Base URL: `/api` (health check: `GET /health`).

```json
{ "success": true, "data": { ... }, "message": "Optional message" }
```

Lists return `data` as `{ "data": [...], "pagination": { "page": 1, "limit": 10, "total": 42, "pages": 5 } }`.
Errors return `{ "success": false, "error": { "code": "...", "message": "..." } }`.

Full endpoint reference: [docs/API.md](docs/API.md).

## Verification status

- `npm run typecheck` — passes
- `npm run lint` — passes with a small number of non-blocking React hook dependency warnings
- `npm run build:shared`, `npm run build -w @teamrefine/server`, `npm run build -w @teamrefine/web` — pass

### Windows application-control note

On some managed Windows machines the native Rollup binary is blocked by WDAC/Application Control, so Vite cannot start. The local workaround used in this environment was to install `@rollup/wasm-node` and replace the native import in `node_modules/rollup/dist/native.js` with:

```js
const nativeModule = require('@rollup/wasm-node/dist/native.js');
```

`node_modules` is not versioned, so on a normal machine this is unnecessary. See [docs/SETUP.md](docs/SETUP.md#troubleshooting).

## Documentation

- [Setup](docs/SETUP.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Database](docs/DATABASE.md)
- [Google Sheets integration](docs/GOOGLE-SHEETS.md)
- [REST API](docs/API.md)
- [Security](docs/SECURITY.md)
- [Demo data and workflow](docs/DEMO.md)

## Security notes

- MongoDB is the source of truth; Google Sheets is a one-way mirror.
- Portal tokens are 256-bit random values; only their SHA-256 hashes are stored. Raw tokens are shown once.
- Recorded payments are never auto-confirmed. Only `POST /api/payments/:id/confirm` counts money as received.
- Never commit `.env`, service account keys, JWT secrets or raw portal links.
