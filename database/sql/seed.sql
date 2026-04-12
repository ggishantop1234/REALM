-- REALM sample seed data aligned with the existing app defaults.

INSERT INTO users (
    id, full_name, email, password_hash, user_type, course, branch, year,
    enrollment_number, verified, created_at
) VALUES
(
    'admin-seed-001',
    'Admin User',
    'admin@realm.com',
    '$2a$10$N9qo8uLOickgx2ZMRZoMye.Uo04oZy4ARAOrwBJqiqD5kqgU.JQ1C',
    'admin',
    'Admin',
    'Admin',
    2025,
    'ADMIN001',
    TRUE,
    NOW()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO events (
    id, title, description, event_date, event_time, type, max_participants,
    created_by, created_by_name, status, location, created_at
) VALUES
(
    'event-1',
    'Career Guidance Workshop',
    'Learn about career paths in technology and interview preparation strategies.',
    CURRENT_DATE + INTERVAL '3 day',
    '14:00',
    'workshop',
    50,
    'admin-seed-001',
    'Admin User',
    'active',
    'Virtual',
    NOW()
),
(
    'event-2',
    'Alumni Networking Session',
    'Connect with alumni and build your professional network.',
    CURRENT_DATE + INTERVAL '7 day',
    '18:00',
    'networking',
    100,
    'admin-seed-001',
    'Admin User',
    'active',
    'Virtual',
    NOW()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO event_tags (event_id, tag) VALUES
('event-1', 'career'),
('event-1', 'technology'),
('event-1', 'interview'),
('event-2', 'networking'),
('event-2', 'alumni'),
('event-2', 'professional')
ON CONFLICT DO NOTHING;

INSERT INTO articles (
    id, title, content, author_id, author_name, published, views, likes,
    featured, read_time, created_at
) VALUES
(
    'article-1',
    'Breaking into the Tech Industry: A Graduate''s Guide',
    'Starting your career in technology can seem daunting, but with the right approach and preparation, you can land your dream role.',
    'admin-seed-001',
    'Admin User',
    TRUE,
    156,
    23,
    TRUE,
    8,
    NOW()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO article_tags (article_id, tag) VALUES
('article-1', 'career'),
('article-1', 'technology'),
('article-1', 'guide')
ON CONFLICT DO NOTHING;
