# REALM DBMS Mini Project Plan

This document converts REALM from JSON-file storage to a proper DBMS-backed mini project using PostgreSQL.

## 1) Why this qualifies as a DBMS mini project

Current backend reads and writes JSON files (`users.json`, `events.json`, `articles.json`, etc.) through a custom `Database` class. The DBMS objective is to replace file-based persistence with normalized relational tables, constraints, indexes, and query analytics.

## 2) Target stack

- **Database**: PostgreSQL 15+
- **Backend**: Existing Node.js/Express app
- **Auth**: Keep JWT + bcrypt logic already present in backend
- **Migration strategy**: API-compatible replacement (same endpoints, new persistence layer)

## 3) Migration phases

### Phase A: Schema and seed setup

1. Create DB:
   ```sql
   CREATE DATABASE realm_db;
   ```
2. Apply schema:
   ```bash
   psql -d realm_db -f database/sql/schema.sql
   ```
3. Seed data:
   ```bash
   psql -d realm_db -f database/sql/seed.sql
   ```

### Phase B: Backend persistence layer

1. Add `pg` dependency in `backend/package.json`.
2. Create `backend/db/pool.js` for shared DB connection pool.
3. Create repository files:
   - `backend/db/users.repo.js`
   - `backend/db/events.repo.js`
   - `backend/db/articles.repo.js`
   - `backend/db/questions.repo.js`
   - `backend/db/notifications.repo.js`
4. Replace JSON `db.read/db.write` operations with SQL in:
   - `/api/register`
   - `/api/login`
   - `/api/dashboard/stats`
   - `/api/dashboard/activities`

### Phase C: DBMS features for evaluation

1. Add indexes (already included in schema).
2. Use `admin_platform_summary` SQL view for admin analytics.
3. Add at least 8 analytical SQL queries for report appendix.
4. Demonstrate constraints (e.g., duplicate email blocked by `UNIQUE`).

## 4) Suggested ER model

- **User** 1—N **Event** (creator)
- **User** N—M **Event** via `event_participants`
- **User** 1—N **Article**
- **User** 1—N **Question**
- **Question** 1—N **QuestionAnswer**
- **User** 1—N **Notification**

## 5) Report checklist (for submission)

- Problem statement + objectives
- ER diagram + relational schema
- Normalization notes (up to 3NF)
- SQL DDL and seed data
- Sample CRUD/API mapping
- Query optimization and index results
- Screenshots (auth, dashboard, analytics)
- Future scope

## 6) Viva/demo checklist

- Show one registration and login flow
- Show admin dashboard counts from SQL view
- Run 2-3 JOIN queries in psql
- Show constraint failure case (duplicate email)
- Show index usage with `EXPLAIN ANALYZE`
