// js/utils.js - Utility and API Helpers

let memoryCsrfToken = null;

function setCsrfToken(token) {
    memoryCsrfToken = token || null;
}

function getCookie(name) {
    const prefix = `${name}=`;
    const parts = document.cookie ? document.cookie.split(';') : [];
    for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i].trim();
        if (part.startsWith(prefix)) {
            return decodeURIComponent(part.slice(prefix.length));
        }
    }
    return null;
}

function getCsrfToken() {
    return getCookie('realm_csrf') || memoryCsrfToken;
}

function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sanitizeUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return null;
    try {
        const parsed = new URL(url.trim());
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return parsed.href;
        }
        return null;
    } catch {
        return null;
    }
}

function formatTimeAgo(dateString) {
    if (!dateString) return '';
    const now = new Date();
    const date = new Date(dateString);
    const diffInSeconds = Math.floor((now - date) / 1000);

    if (diffInSeconds < 60) return 'Just now';

    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) {
        return `${diffInMinutes} minute${diffInMinutes === 1 ? '' : 's'} ago`;
    }

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) {
        return `${diffInHours} hour${diffInHours === 1 ? '' : 's'} ago`;
    }

    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays < 7) {
        return `${diffInDays} day${diffInDays === 1 ? '' : 's'} ago`;
    }

    return date.toLocaleDateString();
}

function formatDate(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
}

function formatTime(timeString) {
    if (!timeString || !timeString.includes(':')) return timeString || '';
    const [rawHours, minutes] = timeString.split(':');
    const hours = Number.parseInt(rawHours, 10);
    const hour12 = hours % 12 || 12;
    const ampm = hours < 12 ? 'AM' : 'PM';
    return `${hour12}:${minutes} ${ampm}`;
}

function truncateText(text, maxLength = 100) {
    const str = String(text || '');
    if (str.length <= maxLength) return str;
    return `${str.slice(0, maxLength)}...`;
}

function capitalizeFirst(str) {
    const s = String(str || '');
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function validatePassword(password) {
    const errors = [];
    const pwd = String(password || '');
    if (pwd.length < 8) errors.push('Password must be at least 8 characters long');
    if (!/[a-z]/.test(pwd)) errors.push('Password must contain at least one lowercase letter');
    if (!/[A-Z]/.test(pwd)) errors.push('Password must contain at least one uppercase letter');
    if (!/[0-9]/.test(pwd)) errors.push('Password must contain at least one number');
    return { isValid: errors.length === 0, errors };
}

async function apiRequest(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = {
        ...(options.body && !(options.body instanceof FormData)
            ? { 'Content-Type': 'application/json' }
            : {}),
        ...(options.headers || {}),
    };

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        const csrfToken = getCsrfToken();
        if (csrfToken) {
            headers['X-CSRF-Token'] = csrfToken;
        }
    }

    const response = await fetch(url, {
        ...options,
        method,
        headers,
        credentials: 'same-origin',
    });

    let data = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
        data = await response.json();
    } else {
        const text = await response.text();
        data = text ? { message: text } : {};
    }

    if (!response.ok) {
        const msg =
            (data && (data.error || data.message)) ||
            `Request failed with status ${response.status}`;
        const err = new Error(msg);
        err.status = response.status;
        err.details = data?.details;
        throw err;
    }

    return data;
}

function highlightSearchTerm(text, searchTerm) {
    const safeText = escapeHtml(text);
    if (!searchTerm) return safeText;
    const escapedTerm = escapeHtml(searchTerm).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedTerm, 'gi');
    return safeText.replace(regex, (match) => `<mark>${match}</mark>`);
}

function debounce(func, wait = 300) {
    let timeout;
    return function executedFunction(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
}

function generateAvatarDataUri(name = 'U') {
    const initials = String(name || 'U')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0] || '')
        .join('')
        .toUpperCase() || 'U';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#667eea"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-size="28" font-weight="600">${escapeHtml(initials)}</text></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

window.utils = {
    setCsrfToken,
    getCsrfToken,
    escapeHtml,
    sanitizeUrl,
    formatTimeAgo,
    formatDate,
    formatTime,
    truncateText,
    capitalizeFirst,
    isValidEmail,
    validatePassword,
    apiRequest,
    highlightSearchTerm,
    debounce,
    generateAvatarDataUri,
};
