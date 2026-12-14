# REALM — Alumni-Student Connection Platform

REALM is a full-stack student-alumni networking, mentorship, event management, and knowledge-sharing platform built with a vanilla HTML/CSS/JavaScript frontend, a modular Node.js/Express backend, and PostgreSQL persistence.

## Architecture

- **Single-Origin Service (`backend/server.js` + `backend/src/app.js`)**: Express 5 serves both the static SPA (`frontend/`) and REST API (`/api/*`).
- **Database (`PostgreSQL` via `pg`)**: 12 relational tables with foreign keys, constraints, indexes, transactions, and versioned SQL migrations (`backend/src/database/migrations/`).
- **Security**:
  - `HttpOnly`, `SameSite=Lax`, `Secure` (production) JWT authentication cookies (`realm_token`) + double-submit CSRF protection (`realm_csrf` / `X-CSRF-Token`).
  - Strict Helmet Content Security Policy (`script-src 'self'; script-src-attr 'none'`) with zero inline event handlers.
  - Role-based access control (`student`, `alumni`, `admin`), ownership checks, bcrypt password hashing, account lockout, and parameterized SQL queries.

## Project Structure

```text
REALM/
├── backend/
│   ├── server.js                    # Entrypoint, migrations, graceful shutdown
│   ├── package.json
│   ├── src/
│   │   ├── app.js                   # Express app factory & security middleware
│   │   ├── config/env.js            # Strict environment validation
│   │   ├── controllers/             # HTTP route controllers
│   │   ├── database/
│   │   │   ├── pool.js              # pg.Pool + transaction helper
│   │   │   ├── migrator.js          # Versioned SQL migration runner
│   │   │   ├── migrations/          # SQL schema migrations
│   │   │   ├── migrateFromJson.js   # Idempotent JSON -> PostgreSQL importer
│   │   │   └── seedAdmin.js         # Secure initial admin CLI/bootstrap
│   │   ├── middleware/              # Auth/CSRF, validation, error handling
│   │   ├── routes/                  # Express routers mounted under /api
│   │   ├── services/                # Business logic & parameterized SQL
│   │   └── utils/                   # Pagination & helpers
│   └── tests/                       # Node test runner + Supertest suites
├── frontend/
│   ├── index.html                   # Single Page Application markup
│   ├── css/styles.css               # Light/dark theme & responsive layout
│   └── js/                          # utils.js, components.js, app.js
├── database/                        # Legacy JSON backups (users, events, articles)
├── docs/
│   ├── PRODUCTION_AUDIT.md          # Phase 1 audit report
│   ├── DATABASE.md                  # PostgreSQL schema & migration guide
│   └── DEPLOYMENT.md                # Render & Railway deployment runbook
├── docker-compose.yml               # Local PostgreSQL 18 setup
├── render.yaml                      # Render Blueprint specification
└── .env.example                     # Environment variable template
```

## Quick Start (Local Development)

### Prerequisites
- Node.js `>= 20.0.0` (verified on Node `24.13.0`)
- PostgreSQL 18 (or Docker Desktop to run `docker-compose.yml`)

### 1. Start PostgreSQL and configure environment
```powershell
docker compose up -d
copy .env.example backend\.env
```

### 2. Install backend dependencies
```powershell
cd backend
npm ci
```

### 3. Run database migrations & create an initial administrator
```powershell
npm run migrate
npm run seed:admin -- --email admin@yourdomain.edu --password StrongAdminPassword123
```

### 4. (Optional) Import legacy JSON data
```powershell
npm run migrate:json
```

### 5. Start the server
```powershell
npm start
```
Open `http://localhost:3000` in your browser.

### Ephemeral In-Memory Development (No Local PostgreSQL)
If PostgreSQL is not installed locally, you can run automated tests or ephemeral dev sessions using `pg-mem`:
```powershell
cd backend
npm test
```
Or for ephemeral dev startup (`USE_PG_MEM=true` is forbidden in production):
```powershell
$env:USE_PG_MEM='true'; npm start
```

## Documentation
- [Production Audit Report](docs/PRODUCTION_AUDIT.md)
- [Database Schema & Migration Guide](docs/DATABASE.md)
- [Production Deployment Guide](docs/DEPLOYMENT.md)
