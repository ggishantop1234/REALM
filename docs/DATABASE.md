# REALM Database Schema & Migration Guide

REALM uses PostgreSQL (`pg`) in production with versioned SQL migrations located in `backend/src/database/migrations/`.

## Tables

| Table | Primary Key | Key Relationships & Constraints |
|---|---|---|
| `schema_migrations` | `version` | Tracks applied SQL migration filenames |
| `users` | `id` | `UNIQUE(email)`, `UNIQUE(enrollment_number)`, `user_type IN ('student','alumni','admin')`, `JSONB` for `skills`, `social_links`, `preferences` |
| `events` | `id` | `created_by -> users(id) ON DELETE SET NULL`, `event_type` & `status` CHECK constraints, `max_participants > 0` |
| `event_participants` | `(event_id, user_id)` | Join table with `ON DELETE CASCADE` to `events` and `users`; prevents duplicate registrations |
| `articles` | `id` | `author_id -> users(id) ON DELETE SET NULL`, `base_likes` preserves legacy counts alongside `article_likes` |
| `article_likes` | `(article_id, user_id)` | Join table with `ON DELETE CASCADE`; prevents duplicate likes |
| `article_comments` | `id` | `article_id -> articles(id) ON DELETE CASCADE`, `author_id -> users(id) ON DELETE SET NULL` |
| `questions` | `id` | `asked_by -> users(id) ON DELETE SET NULL`, `solved` boolean |
| `answers` | `id` | `question_id -> questions(id) ON DELETE CASCADE`, `answered_by -> users(id) ON DELETE SET NULL` |
| `office_hours` | `id` | `alumni_id -> users(id) ON DELETE CASCADE`, `status IN ('available','full','cancelled')` |
| `office_hour_bookings` | `id` | `slot_id -> office_hours(id) ON DELETE CASCADE`, `user_id -> users(id) ON DELETE CASCADE`, `UNIQUE(slot_id, user_id)` |
| `mentorship_requests` | `id` | `student_id -> users(id) ON DELETE CASCADE`, `alumni_id -> users(id) ON DELETE CASCADE`, `status IN ('pending','accepted','rejected','completed')` |
| `notifications` | `id` | `user_id -> users(id) ON DELETE CASCADE`, `type IN ('info','success','warning','error')` |

## Running Migrations

```powershell
cd backend
npm run migrate
```

`backend/src/database/migrator.js` wraps each pending `.sql` file in `BEGIN ... COMMIT` and records its filename in `schema_migrations`. `backend/server.js` also executes `runMigrations()` automatically on startup.

## JSON-to-PostgreSQL Data Import Procedure

Existing JSON files in `database/` (`users.json`, `events.json`, `articles.json`, plus optional `questions.json`, `office_hours.json`, `mentorship_requests.json`, `notifications.json`) are preserved untouched as backups.

### Import Steps

1. Ensure `DATABASE_URL` points to your target PostgreSQL database and schema migrations are applied (`npm run migrate`).
2. Run the idempotent import utility:
   ```powershell
   cd backend
   npm run migrate:json
   ```
3. Inspect the printed JSON report:
   - `migrated`: counts of newly inserted rows per table.
   - `skippedExisting`: rows whose `id` already existed in PostgreSQL (safe to re-run without overwriting existing production data).
   - `rejected`: malformed records or conflicts with explicit rejection reasons.
   - `warnings`: non-fatal relational warnings (e.g., legacy `createdBy` / `authorId` referencing deleted users, preserved via `created_by_name` / `author_name` with `NULL` foreign key).
4. **Legacy Admin Password Note**: If `database/users.json` contains a legacy admin record whose password hash is unknown, reset or create a verified administrator via `npm run seed:admin -- --email ... --password ...` (with `--force` if replacing/adding an admin alongside an existing one).
