# REALM — Complete Production Readiness Audit Report

**Branch audited:** `production-readiness` (compared against `HEAD` `78be9ab`)
**Audit scope:** Full repository (`backend/`, `frontend/`, `database/`, Git diff, dependencies, and runtime contracts)

---

## 1. Existing Architecture

REALM is a student-alumni networking and collaboration platform built as a single-origin Node.js/Express application serving a vanilla HTML/CSS/JavaScript Single Page Application (SPA) from `frontend/` and RESTful JSON APIs under `/api/*` backed by JSON flat files in `database/`.

### Repository Layout (Pre-Refactor)
- `backend/server.js` (453 lines, rewritten from 841 lines in `HEAD`): Monolithic Express 5 server containing middleware, a `Database` JSON-file wrapper, seed initialization, auth, all route handlers, error handling, and static file serving.
- `backend/package.json` & `backend/package-lock.json`: Express 5.1.0, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `compression`, `morgan`, `dotenv`, `multer`, `nodemailer`.
- `frontend/index.html`, `frontend/css/styles.css`, `frontend/js/app.js`, `frontend/js/components.js`, `frontend/js/utils.js`: Vanilla SPA with role-based sidebar links (student, alumni, admin), theme toggle, modals, toasts, and API fetch wrappers.
- `database/`: `users.json`, `events.json`, `articles.json` (plus runtime-created `questions.json`, `office_hours.json`, `mentorship_requests.json`, `notifications.json`).
- `package-lock.json` (root): Untracked empty lockfile (`{"name":"REALM","lockfileVersion":3,"requires":true,"packages":{}}`).

### Git Diff Summary (`backend/server.js` vs `HEAD`)
The local rewrite (`+396 / -784` lines) expanded the API surface from auth + dashboard stats/activities to full endpoints for Events, Articles, Q&A, Office Hours, Mentorship, Notifications, Global Search, Profile CRUD, and Admin management. However, the rewrite also:
- Removed `AuthService.validatePasswordStrength`, `validateInput` schema middleware, JSON backup/restore logic, `morgan('combined')` in production, production error redaction, and `SIGTERM`/`SIGINT` graceful shutdown handlers.
- Introduced a hardcoded fallback JWT secret (`realm-super-secret-jwt-key-2024`), relaxed rate limits (`5 -> 20` on auth, `100 -> 500` on general), added `'unsafe-inline'` to `script-src` CSP, and hardcoded `localhost` CORS origins.

---

## 2. Implemented Features (Backend)

| Domain | Endpoints Present | Notes |
|---|---|---|
| **Auth & Profile** | `POST /api/register`, `POST /api/login`, `GET /api/profile`, `PUT /api/profile` | JWT auth (`1d` / `30d`), account lockout after 5 failed attempts, `safeUser()` projection |
| **Dashboard** | `GET /api/dashboard/stats`, `GET /api/dashboard/activities` | Role-specific metrics (computed from real data, replacing `HEAD`'s `Math.random()` mocks) and recent activity feed |
| **Events** | `GET /api/events`, `GET /api/events/:id`, `POST /api/events`, `PUT /api/events/:id`, `DELETE /api/events/:id`, `POST /api/events/:id/register`, `POST /api/events/:id/unregister`, `GET /api/my-events` | Pagination, type/search filters, capacity check, creator notification on registration |
| **Articles** | `GET /api/articles`, `GET /api/articles/:id`, `POST /api/articles`, `PUT /api/articles/:id`, `DELETE /api/articles/:id`, `POST /api/articles/:id/like`, `POST /api/articles/:id/comment` | Publishing restricted to `alumni`/`admin`, view counter, like toggle, comments |
| **Q&A** | `GET /api/questions`, `GET /api/questions/:id`, `POST /api/questions`, `POST /api/questions/:id/answer`, `PATCH /api/questions/:qid/answers/:aid/accept`, `DELETE /api/questions/:id` | Asker-only answer acceptance, notifications on answer |
| **Office Hours** | `GET /api/office-hours`, `POST /api/office-hours`, `POST /api/office-hours/:id/book`, `DELETE /api/office-hours/:id` | Alumni/Admin slot creation, student booking with capacity check |
| **Mentorship** | `GET /api/alumni`, `POST /api/mentorship`, `GET /api/mentorship`, `PATCH /api/mentorship/:id` | Verified alumni discovery, mentorship requests, accept/reject/complete |
| **Notifications & Search** | `GET /api/notifications`, `POST /api/notifications/mark-read`, `GET /api/search` | User-scoped notifications, multi-entity search |
| **Admin** | `GET /api/admin/users`, `POST /api/admin/verify-user/:id`, `DELETE /api/admin/users/:id`, `GET /api/admin/stats`, `POST /api/admin/notify` | User listing, verification, deletion, platform stats, broadcast notifications |
| **Health & SPA** | `GET /api/health`, SPA fallback `*` | Returns uptime/env/timestamp; serves `index.html` for non-API paths |

---

## 3. Incomplete Features

1. **Frontend Views & Tabs Missing (16 of 19 sidebar tabs do not exist in DOM):**
   `frontend/index.html` only defines `#dashboard-tab`, `#profile-tab`, and `#events-tab`. All other navigation links (`mentorship`, `articles`, `qa`, `office-hours-student`, `network`, `office-hours`, `host-events`, `write-article`, `my-events`, `mentorship-manage`, `admin-overview`, `admin-users`, `admin-events`, `admin-content`, `admin-analytics`, `admin-settings`) have no corresponding `<div id="<tab>-tab">` containers or controllers.
2. **Stubbed Frontend Actions:**
   - `answerQuestion()` in `frontend/js/app.js` only shows an info alert (`"Answer functionality will be implemented next!"`).
   - `saveProfile()` in `frontend/js/components.js` never calls `PUT /api/profile` — it only shows a toast and closes the modal.
   - `saveSettings()` in `frontend/js/components.js` is a no-op toast.
   - `changeProfileImage()` triggers a hidden `<input type="file">` with no `change` handler and no backend upload endpoint (`multer` is installed in `backend/package.json` but unused).
   - `#quickActions` (`action-grid`) and `#recentActivities` (`activity-list`) in `dashboard-tab` are empty placeholders never populated by `app.js`.
   - `forgot-password` link (`href="#"`) and `rememberMe` checkbox have no implementation.
   - Global search input (`#globalSearch`) has no event listener wired to `GET /api/search`.
3. **Profile Sidebar Stats Hardcoded:** `Profile Views: 12` and `Connections: 8` are hardcoded in `index.html`, while `#profileFullName`, `#profileRole`, `#verificationStatus`, and `#memberSince` are never updated.
4. **Pagination Controls:** `loadMoreEvents` button exists in HTML with no listener; no pagination UI exists for articles, Q&A, or admin users.
5. **Automated Test Suite:** `backend/package.json` `"test"` script is `"echo \"Error: no test specified\" && exit 1"`. Zero tests exist.

---

## 4. Critical Bugs

1. **Paginated Response vs Array Type Mismatch (`app.js`):**
   `GET /api/events`, `GET /api/articles`, `GET /api/questions`, and `GET /api/admin/users` return `{ data: [...], total, page, limit, pages }`. However, `app.js` (`loadEvents`, `loadArticles`, `loadQuestions`, `loadAdminUsers`) passes the entire response object to `displayEvents(events)` / `displayArticles(articles)` / `displayQuestions(questions)` / `displayAdminUsers(users)` and calls `.length` and `.map(...)`, throwing `TypeError: *.map is not a function`.
2. **Broken Tab Switching (`app.js`):**
   - `switchTab(e.target.dataset.tab)` uses `e.target` instead of `e.currentTarget`, so clicking an icon `<i>` or `<span>` inside `<a data-tab="...">` passes `undefined`.
   - `document.getElementById(`${tabName}-tab`).classList.add('active')` throws `Cannot read properties of null` for the 16 missing tab containers.
3. **Duplicate `DOMContentLoaded` Initialization (`app.js`):**
   `app.js` registers two `DOMContentLoaded` handlers (lines 3–23 and 34–42), both calling `loadUserProfile()` and `setupEventListeners()`, attaching duplicate event listeners to login, register, and logout forms.
4. **Script Load Order & Uninitialized Globals (`index.html`, `components.js`):**
   `app.js` is loaded before `components.js` and `utils.js`. `components.js` references `formatTimeAgo` (from `utils.js`) and starts a 30s `loadNotifications` interval only if `authToken` is already set synchronously at `DOMContentLoaded`.
5. **Broken `highlightSearchTerm` (`utils.js:246`):**
   Calls `new Date(searchTerm, 'gi')` instead of `new RegExp(...)` (and lacks regex escaping).
6. **Post-Pagination Filtering Bug (`server.js`):**
   `GET /api/articles` (`tag` filter) and `GET /api/questions` (`unanswered` and `tag` filters) filter `result.data` *after* `db.query()` slices the page, corrupting `total`, `pages`, and page item counts.
7. **`mark-read` Crash on Missing Body (`server.js:398`):**
   `POST /api/notifications/mark-read` calls `notificationIds.includes(n.id)` without verifying `Array.isArray(notificationIds)`, causing a 500 `TypeError` on malformed requests.
8. **Admin Seed Password Mismatch:**
   `index.html` hints `Demo Admin: admin@realm.com / admin123`; `server.js` logs `admin@realm.com / Admin123!`; `database/users.json` contains `$2a$10$N9qo8uLOickgx2ZMRZoMye.Uo04oZy4ARAOrwBJqiqD5kqgU.JQ1C` (the bcrypt hash of `secret`, not `admin123` or `Admin123!`).
9. **Event Filter Mismatch:**
   `applyEventFilters()` in `components.js` calls `loadEvents({ type, dateFrom, dateTo })`, but `loadEvents()` in `app.js` takes no arguments and `GET /api/events` ignores `dateFrom`/`dateTo`.
10. **External Broken Avatar Placeholder (`index.html`):**
    `https://via.placeholder.com/40` and `150` rely on a third-party placeholder service that frequently fails DNS/TLS resolution.

---

## 5. Security Vulnerabilities

1. **Hardcoded JWT Fallback Secret (`server.js:16`):**
   `JWT_SECRET = process.env.JWT_SECRET || 'realm-super-secret-jwt-key-2024'` allows token forgery if `JWT_SECRET` is omitted in production.
2. **Default Seeded Admin Password (`server.js:70`):**
   Auto-creates `admin@realm.com` with hardcoded `Admin123!` and logs credentials to stdout on every startup if no admin exists.
3. **JWT Stored in `localStorage` (`app.js`):**
   Vulnerable to exfiltration via any XSS payload. Needs `HttpOnly`, `SameSite`, `Secure` (in production) cookies with CSRF protection.
4. **DOM XSS Across Frontend Templates (`app.js`, `components.js`):**
   User-controlled strings (`fullName`, `title`, `description`, `content`, `bio`, `tags`, `notification.title`, `notification.message`, `askedByName`, `authorName`) are interpolated directly into `innerHTML` and inline `onclick="..."` attributes without escaping.
5. **Weak Content Security Policy (`server.js:19`):**
   `scriptSrc: ["'self'", "'unsafe-inline'"]` permits inline scripts and inline event handlers (`onclick=...`), defeating XSS mitigation.
6. **Missing Business-Logic & Authorization Checks:**
   - `GET /api/articles/:id` returns unpublished (`published: false`) articles to unauthenticated callers.
   - `GET /api/events/:id` returns inactive/cancelled events without restriction.
   - `POST /api/events/:id/register` does not verify `event.status === 'active'` or prevent registering for past events.
   - `POST /api/office-hours/:id/book` does not verify the slot is in the future or prevent alumni from booking their own slots.
   - `POST /api/mentorship` does not prevent self-requests, restrict to verified target alumni, or restrict non-alumni/self-mentorship abuse.
   - `GET /api/mentorship` returns `alumniId === req.user.id` for admins instead of all/managed requests.
   - `PUT /api/events/:id`, `PUT /api/articles/:id`, `PUT /api/profile` copy unvalidated fields directly from `req.body` (allowing invalid types, negative `maxParticipants`, `javascript:` URLs in `socialLinks`, etc.).
   - `DELETE /api/admin/users/:id` only guards against deleting `'admin-001'`, allowing deletion of the current admin or other admins.
   - `POST /api/register` accepts weak 6-char passwords, unvalidated email formats, and invalid `year` (`NaN`).
7. **Error & Status Code Leakage:**
   - Global error handler returns `{ error: err.message }` in production (leaking internal stack/DB errors).
   - `POST /api/login` returns `400` instead of `401` on invalid credentials; `authMW` returns `403` instead of `401` on expired/invalid tokens.
8. **Missing Reverse-Proxy Trust & Strict Prod CORS:**
   No `app.set('trust proxy', 1)` in production (breaks `express-rate-limit` client IP detection and `Secure` cookies behind Render/Railway proxies), and CORS origins are hardcoded to `localhost`.

---

## 6. Database Problems

1. **No Concurrency Control / Race Conditions:** Read-modify-write JSON file operations can drop concurrent writes and allow event capacity or office-hour booking limits to be exceeded.
2. **Broken Referential Integrity:** `database/events.json` (`createdBy: "admin-1757528140633"`) and `database/articles.json` (`authorId: "admin-1757528140634"`) reference nonexistent user IDs (`database/users.json` has `"admin-1757525039056"`). Deleting a user leaves orphaned records.
3. **Ephemeral Filesystem Incompatibility:** JSON files stored on disk are wiped on container restarts/redeploys on PaaS providers like Render and Railway.
4. **Full-Table Scans & `db.query` Type Coercion:** Every read parses full JSON files synchronously (`readFileSync`), and `db.query` filters with `String(i[k]).toLowerCase() === String(v).toLowerCase()` with no indexing.

---

## 7. API Incompatibilities Summary

| Frontend Call | Expected by Frontend | Actual Backend Behavior |
|---|---|---|
| `GET /api/events` | Array of events | `{ data: [...], total, page, limit, pages }` |
| `GET /api/articles` | Array of articles | `{ data: [...], total, page, limit, pages }` |
| `GET /api/questions` | Array of questions | `{ data: [...], total, page, limit, pages }` |
| `GET /api/admin/users` | Array of users | `{ data: [...], total, page, limit, pages }` |
| `GET /api/events?type=...&dateFrom=...&dateTo=...` | Filtered events | `dateFrom`/`dateTo` ignored |
| `PUT /api/profile` | Called on profile save | Frontend `saveProfile()` never calls backend |
| `POST /api/questions/:id/answer` | Modal/form to submit answer | Frontend `answerQuestion()` is a stub |
| `GET /api/office-hours`, `POST /api/office-hours/:id/book`, `DELETE /api/office-hours/:id` | Student booking & alumni slot list | Frontend has no views or fetch calls |
| `GET /api/alumni`, `POST /api/mentorship`, `GET /api/mentorship`, `PATCH /api/mentorship/:id` | Mentorship & alumni network UI | Frontend has no views or fetch calls |
| `GET /api/search?q=...` | Navbar search dropdown | Frontend has no search input handler |
| `GET /api/dashboard/activities` | Activity feed in `#recentActivities` | Frontend never calls endpoint |
| `GET /api/admin/stats`, `POST /api/admin/notify`, `DELETE /api/admin/users/:id` | Admin panel tabs | Frontend has no tabs or fetch calls |

---

## 8. Deployment Blockers

1. **JSON file persistence** instead of PostgreSQL (data lost on redeploy; no `pg` dependency or schema/migrations).
2. **Hardcoded `JWT_SECRET` fallback and default admin password** (`Admin123!`).
3. **Broken frontend runtime** (16 missing tabs, paginated object `.map()` crashes, `localStorage` tokens, inline script CSP).
4. **Hardcoded `localhost` CORS** and missing `trust proxy` configuration for PaaS TLS termination.
5. **No environment validation** on startup for `DATABASE_URL` and `JWT_SECRET` in production.
6. **No automated test suite**, `.env.example`, database migration scripts, or deployment runbooks.
7. **Untracked empty root `package-lock.json`** interfering with workspace dependency resolution.

---

## 9. Recommended Implementation Order

1. **Phase 2 & 3 (PostgreSQL Schema + Modular Backend Refactor):**
   Design the 12-table PostgreSQL schema with proper foreign keys, constraints, indexes, versioned SQL migrations, and `pg` connection pool + JSON-to-PostgreSQL import utility. Refactor `backend/server.js` into modular `src/config/`, `src/database/`, `src/middleware/`, `src/services/`, `src/controllers/`, `src/routes/`, and `src/utils/` with centralized error handling, input validation, and business-logic enforcement.
2. **Phase 4 (Authentication & Security Hardening):**
   Enforce `JWT_SECRET` in production, remove hardcoded admin passwords (add secure admin bootstrap CLI/env flow), migrate auth to `HttpOnly` cookies + CSRF protection, tighten CSP (`script-src 'self'` without `'unsafe-inline'`), configure `trust proxy` and env-driven CORS, and sanitize/redact production errors.
3. **Phase 5 (Frontend Integration & XSS Remediation):**
   Implement all missing tabs and features in `frontend/index.html`, `app.js`, `components.js`, and `utils.js` (events, my-events, host-event, articles, write-article, Q&A with answers & accept, office hours booking/management, mentorship & alumni network, global search, dashboard quick actions & activities, full admin panel, profile editing & real stats), replace `innerHTML` user data interpolation with safe escaping/DOM APIs, and eliminate inline `onclick` handlers.
4. **Phase 6 (Automated Testing):**
   Add integration & security tests (Node test runner + Supertest) covering auth, RBAC, events, articles, Q&A, mentorship, office hours, notifications, admin, XSS/SQLi/validation, and JSON migration.
5. **Phase 7 & 8 (Deployment Readiness & Verification):**
   Create `.env.example`, root `.gitignore` improvements, `docker-compose.yml` (local Postgres), `render.yaml`, `README.md`, `docs/DATABASE.md`, `docs/DEPLOYMENT.md`, and run full end-to-end verification.
