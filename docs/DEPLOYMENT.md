# REALM Production Deployment Guide

REALM is designed as a single-origin Node.js/Express service serving both the static frontend (`frontend/`) and the REST API (`/api/*`), backed by managed PostgreSQL.

---

## Hosting Provider Comparison: Render vs. Railway

| Capability | Render | Railway |
|---|---|---|
| **Architecture Fit** | Native Node.js Web Service + Managed PostgreSQL (`render.yaml` Blueprint) | Nixpacks/Railpack Node.js Service + Managed PostgreSQL Plugin |
| **Free Tier Web Behavior** | 512 MB RAM, spins down after 15 min inactivity (cold start delay) | Free tier ($5/mo usage credit) sleeps after 5–10 min inactivity |
| **Free Database Persistence** | **Free Postgres expires 30 days after creation** (1 GB limit, 1 per workspace, no automated backups) | Free tier includes 0.5 GB volume storage within $5/mo credit limit |
| **Production Always-On** | Paid Web Service (`Starter`+) + Paid Managed Postgres (persistent, automated backups) | Hobby Plan ($5/mo base + usage overages; typical small Express+Postgres ~$6–$12/mo, always-on) |
| **Recommendation** | **Default choice** via `render.yaml` Blueprint; upgrade Postgres to a paid plan before 30 days for persistent data | Strong alternative if you want usage-based always-on billing without cold starts |

> **Important:** Do not rely on free-tier local filesystem storage or expiring free-tier databases for real user data. Always use a persistent managed PostgreSQL instance in production.

---

## Required Environment Variables

| Variable | Required in Prod | Description |
|---|---|---|
| `NODE_ENV` | Yes | Set to `production` |
| `PORT` | Yes (injected by PaaS) | HTTP port (defaults to `3000`) |
| `DATABASE_URL` | **Yes** | PostgreSQL connection string (`postgres://...`) |
| `JWT_SECRET` | **Yes** | Strong random secret (`>= 32` characters). Server refuses to start without it in production. |
| `DB_SSL` | Recommended `true` | Enables TLS for managed cloud PostgreSQL |
| `DB_SSL_REJECT_UNAUTHORIZED` | Optional (`false` by default) | Set `true` if supplying a trusted CA cert |
| `TRUST_PROXY` | Recommended `1` | Enables `express-rate-limit` & `Secure` cookies behind PaaS TLS termination |
| `COOKIE_SECURE` | Recommended `true` | Marks `realm_token` and `realm_csrf` cookies as `Secure` over HTTPS |
| `COOKIE_SAMESITE` | Optional (`lax`) | SameSite policy for auth/CSRF cookies |
| `CORS_ORIGINS` | Optional (empty for same-origin) | Comma-separated extra origins if hosting frontend separately |
| `ADMIN_BOOTSTRAP_EMAIL` | First boot only | Optional email for initial admin creation |
| `ADMIN_BOOTSTRAP_PASSWORD` | First boot only | Optional strong password (`>= 8` chars, upper, lower, number) for initial admin creation |

---

## Option A: Deploy to Render (Default)

1. Push the repository (with `render.yaml` at the root) to GitHub.
2. In the Render Dashboard, click **New + -> Blueprint** and select the `REALM` repository.
3. Render reads `render.yaml`:
   - Creates web service `realm-web` with `rootDir: backend`, `buildCommand: npm ci`, `startCommand: npm start`, `healthCheckPath: /api/health`.
   - Creates PostgreSQL database `realm-db` (version 18) and injects `DATABASE_URL` over the private network.
   - Auto-generates a strong `JWT_SECRET`.
4. **Create Initial Administrator**:
   - Either temporarily set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` in Render Environment Variables for the first deploy (then remove them), **or** open the Render Web Service **Shell** and run:
     ```bash
     npm run seed:admin -- --email admin@yourdomain.edu --password "YourStrongPassword123"
     ```
5. **Migrate Existing JSON Data (Optional)**:
   If migrating existing data from `database/*.json`, run once from the Render Shell (or locally against the external `DATABASE_URL` with `DB_SSL=true`):
   ```bash
   npm run migrate:json
   ```
6. **Verify Live Deployment**:
   - `GET https://<your-app>.onrender.com/api/health` returns `200 OK` with `"status": "ok"` and `"database": "connected"`.
   - Upgrade `realm-db` from `free` to a paid plan before the 30-day free database expiration window.

---

## Option B: Deploy to Railway

1. Create a new project in Railway and attach a **PostgreSQL** service.
2. Add a **GitHub Repo** service pointing to `REALM`.
3. Configure the service settings:
   - **Root Directory**: `backend`
   - **Build Command**: `npm ci`
   - **Start Command**: `npm start`
   - **Healthcheck Path**: `/api/health`
4. Set environment variables on the Node service:
   - `NODE_ENV=production`
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}`
   - `JWT_SECRET=<32+ char random hex>`
   - `DB_SSL=true`
   - `TRUST_PROXY=1`
   - `COOKIE_SECURE=true`
5. Generate a public domain in Railway networking settings, then run `npm run seed:admin` via Railway CLI (`railway run npm run seed:admin -- ...`).
