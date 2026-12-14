const crypto = require('crypto');

function genId(prefix = '') {
  const core = Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
  return prefix ? `${prefix}-${core}` : core;
}

function formatDateOnly(value) {
  if (!value) return '';
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  const str = String(value);
  return str.length >= 10 ? str.slice(0, 10) : str;
}

function toIsoString(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function parseTags(tags) {
  if (Array.isArray(tags)) {
    return [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 20);
  }
  if (typeof tags === 'string') {
    return [...new Set(tags.split(',').map((t) => t.trim()).filter(Boolean))].slice(0, 20);
  }
  return [];
}

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    userType: row.user_type,
    course: row.course,
    branch: row.branch,
    year: row.graduation_year,
    enrollmentNumber: row.enrollment_number,
    verified: Boolean(row.verified),
    profileImage: row.profile_image || null,
    bio: row.bio || '',
    skills: Array.isArray(row.skills) ? row.skills : [],
    socialLinks: row.social_links && typeof row.social_links === 'object' ? row.social_links : {},
    preferences:
      row.preferences && typeof row.preferences === 'object'
        ? row.preferences
        : { emailNotifications: true, theme: 'light', language: 'en' },
    lastActive: toIsoString(row.last_active),
    createdAt: toIsoString(row.created_at),
  };
}

function buildInPlaceholders(values, startIndex = 1) {
  return values.map((_, idx) => `$${startIndex + idx}`).join(', ');
}

module.exports = {
  genId,
  formatDateOnly,
  toIsoString,
  parseTags,
  mapUserRow,
  buildInPlaceholders,
};
