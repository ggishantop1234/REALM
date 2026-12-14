-- REALM Initial PostgreSQL Schema
-- Migration: 001_initial_schema.sql

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  user_type VARCHAR(20) NOT NULL CHECK (user_type IN ('student', 'alumni', 'admin')),
  course VARCHAR(120) NOT NULL,
  branch VARCHAR(120) NOT NULL,
  graduation_year INTEGER NOT NULL CHECK (graduation_year BETWEEN 1950 AND 2100),
  enrollment_number VARCHAR(80) NOT NULL UNIQUE,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  profile_image TEXT,
  bio TEXT NOT NULL DEFAULT '',
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  social_links JSONB NOT NULL DEFAULT '{}'::jsonb,
  preferences JSONB NOT NULL DEFAULT '{"emailNotifications":true,"theme":"light","language":"en"}'::jsonb,
  login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  last_active TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_type_verified ON users (user_type, verified);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at DESC);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  event_date DATE NOT NULL,
  event_time VARCHAR(20) NOT NULL,
  event_type VARCHAR(40) NOT NULL CHECK (event_type IN ('workshop', 'webinar', 'networking', 'ama', 'seminar', 'other')),
  max_participants INTEGER NOT NULL DEFAULT 50 CHECK (max_participants > 0 AND max_participants <= 10000),
  location VARCHAR(255) NOT NULL DEFAULT 'Virtual',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_by_name VARCHAR(150) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled', 'completed')),
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_status_date ON events (status, event_date ASC);
CREATE INDEX IF NOT EXISTS idx_events_created_by ON events (created_by);

CREATE TABLE IF NOT EXISTS event_participants (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_event_participants_user ON event_participants (user_id);

CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  title VARCHAR(250) NOT NULL,
  content TEXT NOT NULL,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name VARCHAR(150) NOT NULL,
  published BOOLEAN NOT NULL DEFAULT TRUE,
  views INTEGER NOT NULL DEFAULT 0,
  base_likes INTEGER NOT NULL DEFAULT 0,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  read_time INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_articles_published_created ON articles (published, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_author ON articles (author_id);

CREATE TABLE IF NOT EXISTS article_likes (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (article_id, user_id)
);

CREATE TABLE IF NOT EXISTS article_comments (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name VARCHAR(150) NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_article_comments_article ON article_comments (article_id, created_at ASC);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  title VARCHAR(250) NOT NULL,
  content TEXT NOT NULL,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  asked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  asked_by_name VARCHAR(150) NOT NULL,
  votes INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  solved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_questions_created_at ON questions (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_questions_asked_by ON questions (asked_by);

CREATE TABLE IF NOT EXISTS answers (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  answered_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  answered_by_name VARCHAR(150) NOT NULL,
  answered_by_type VARCHAR(20) NOT NULL,
  content TEXT NOT NULL,
  votes INTEGER NOT NULL DEFAULT 0,
  accepted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_answers_question ON answers (question_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_answers_answered_by ON answers (answered_by);

CREATE TABLE IF NOT EXISTS office_hours (
  id TEXT PRIMARY KEY,
  alumni_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alumni_name VARCHAR(150) NOT NULL,
  alumni_course VARCHAR(120) NOT NULL DEFAULT '',
  alumni_bio TEXT NOT NULL DEFAULT '',
  slot_date DATE NOT NULL,
  start_time VARCHAR(20) NOT NULL,
  end_time VARCHAR(20) NOT NULL,
  description TEXT NOT NULL DEFAULT 'Open for questions and guidance',
  max_bookings INTEGER NOT NULL DEFAULT 1 CHECK (max_bookings > 0 AND max_bookings <= 50),
  status VARCHAR(20) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'full', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_office_hours_date ON office_hours (slot_date ASC);
CREATE INDEX IF NOT EXISTS idx_office_hours_alumni ON office_hours (alumni_id);

CREATE TABLE IF NOT EXISTS office_hour_bookings (
  id TEXT PRIMARY KEY,
  slot_id TEXT NOT NULL REFERENCES office_hours(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name VARCHAR(150) NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  booked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (slot_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_office_hour_bookings_user ON office_hour_bookings (user_id);

CREATE TABLE IF NOT EXISTS mentorship_requests (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_name VARCHAR(150) NOT NULL,
  alumni_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alumni_name VARCHAR(150) NOT NULL,
  topic VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  preferred_time VARCHAR(120) NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'completed')),
  response_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mentorship_student ON mentorship_requests (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mentorship_alumni ON mentorship_requests (alumni_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  type VARCHAR(20) NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'success', 'warning', 'error')),
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications (user_id, read, created_at DESC);
