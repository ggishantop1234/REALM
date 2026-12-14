const { AppError } = require('./errorHandler');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 255 && EMAIL_REGEX.test(email.trim());
}

function isValidHttpUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function validatePasswordStrength(password) {
  const errors = [];
  if (typeof password !== 'string' || password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }
  if (typeof password === 'string' && password.length > 128) {
    errors.push('Password must be at most 128 characters long');
  }
  if (!/[a-z]/.test(password || '')) {
    errors.push('Password must contain at least one lowercase letter');
  }
  if (!/[A-Z]/.test(password || '')) {
    errors.push('Password must contain at least one uppercase letter');
  }
  if (!/[0-9]/.test(password || '')) {
    errors.push('Password must contain at least one number');
  }
  return {
    isValid: errors.length === 0,
    errors,
  };
}

function requireNonEmptyString(value, fieldName, { min = 1, max = 500 } = {}) {
  if (typeof value !== 'string') {
    throw new AppError(400, `${fieldName} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length < min) {
    throw new AppError(400, `${fieldName} must be at least ${min} character(s)`);
  }
  if (trimmed.length > max) {
    throw new AppError(400, `${fieldName} must be at most ${max} characters`);
  }
  return trimmed;
}

function validateDateString(value, fieldName = 'date') {
  if (typeof value !== 'string' || !DATE_REGEX.test(value.trim())) {
    throw new AppError(400, `${fieldName} must be in YYYY-MM-DD format`);
  }
  const parsed = new Date(`${value.trim()}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value.trim()) {
    throw new AppError(400, `${fieldName} is not a valid calendar date`);
  }
  return value.trim();
}

function validateTimeString(value, fieldName = 'time') {
  if (typeof value !== 'string' || !TIME_REGEX.test(value.trim())) {
    throw new AppError(400, `${fieldName} must be in HH:MM 24-hour format`);
  }
  return value.trim();
}

function validateIntRange(value, fieldName, min, max, fallback = undefined) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    throw new AppError(400, `${fieldName} is required`);
  }
  const num = Number.parseInt(value, 10);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new AppError(400, `${fieldName} must be an integer between ${min} and ${max}`);
  }
  return num;
}

function validateEnum(value, fieldName, allowed) {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw new AppError(400, `${fieldName} must be one of: ${allowed.join(', ')}`);
  }
  return value;
}

module.exports = {
  isValidEmail,
  isValidHttpUrl,
  validatePasswordStrength,
  requireNonEmptyString,
  validateDateString,
  validateTimeString,
  validateIntRange,
  validateEnum,
};
