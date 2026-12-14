// js/components.js - Safe UI Components and Modals

let notificationIntervalId = null;

function createModal(title, bodyHtml, actions = []) {
    const modalContainer = document.getElementById('modalContainer');
    const modalId = `modal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = modalId;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    const content = document.createElement('div');
    content.className = 'modal-content';

    const header = document.createElement('div');
    header.className = 'modal-header';
    const h3 = document.createElement('h3');
    h3.textContent = title;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'modal-close';
    closeBtn.setAttribute('aria-label', 'Close modal');
    closeBtn.innerHTML = '<i class="fas fa-times"></i>';
    closeBtn.addEventListener('click', () => closeModal(modalId));
    header.append(h3, closeBtn);

    const body = document.createElement('div');
    body.className = 'modal-body';
    if (typeof bodyHtml === 'string') {
        body.innerHTML = bodyHtml;
    } else if (bodyHtml instanceof Node) {
        body.appendChild(bodyHtml);
    }

    const footer = document.createElement('div');
    footer.className = 'modal-footer';
    actions.forEach((action) => {
        const btn = document.createElement('button');
        btn.type = action.type || 'button';
        btn.className = `btn ${action.class || 'btn-secondary'}`;
        btn.textContent = action.text;
        if (typeof action.onClick === 'function') {
            btn.addEventListener('click', () => action.onClick(modalId, modal));
        }
        footer.appendChild(btn);
    });

    content.append(header, body, footer);
    modal.appendChild(content);
    modalContainer.appendChild(modal);

    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            closeModal(modalId);
        }
    });

    setTimeout(() => modal.classList.add('active'), 10);
    return modalId;
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('active');
        setTimeout(() => modal.remove(), 250);
    }
}

function closeAllModals() {
    document.querySelectorAll('.modal-overlay').forEach((m) => m.remove());
}

function showToast(message, type = 'info', duration = 4500) {
    const toastContainer = document.getElementById('toastContainer');
    if (!toastContainer) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = {
        success: 'fas fa-check-circle',
        error: 'fas fa-exclamation-circle',
        warning: 'fas fa-exclamation-triangle',
        info: 'fas fa-info-circle',
    };

    const content = document.createElement('div');
    content.className = 'toast-content';

    const icon = document.createElement('i');
    icon.className = `toast-icon ${icons[type] || icons.info}`;

    const msgWrap = document.createElement('div');
    msgWrap.className = 'toast-message';
    const titleEl = document.createElement('div');
    titleEl.className = 'toast-title';
    titleEl.textContent = window.utils.capitalizeFirst(type);
    const descEl = document.createElement('div');
    descEl.className = 'toast-description';
    descEl.textContent = String(message || '');
    msgWrap.append(titleEl, descEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.innerHTML = '<i class="fas fa-times"></i>';
    closeBtn.addEventListener('click', () => toast.remove());

    content.append(icon, msgWrap, closeBtn);
    toast.appendChild(content);
    toastContainer.appendChild(toast);

    setTimeout(() => {
        if (toast.parentElement) toast.remove();
    }, duration);
}

function setLoadingState(element, loading = true) {
    if (!element) return;
    if (loading) {
        element.classList.add('loading');
        element.disabled = true;
    } else {
        element.classList.remove('loading');
        element.disabled = false;
    }
}

function applyTheme(theme) {
    let resolved = theme;
    if (theme === 'auto') {
        resolved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
    }
    document.documentElement.setAttribute('data-theme', resolved || 'light');
    const themeToggleIcon = document.querySelector('.theme-toggle i');
    if (themeToggleIcon) {
        themeToggleIcon.className = resolved === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
    }
}

function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('theme', newTheme);
    applyTheme(newTheme);
}

function initializeTheme() {
    const savedTheme = localStorage.getItem('theme') || 'light';
    applyTheme(savedTheme);
}

function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    if (window.innerWidth <= 768) {
        sidebar.classList.toggle('open');
        let overlay = document.querySelector('.sidebar-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.className = 'sidebar-overlay';
            overlay.addEventListener('click', toggleSidebar);
            document.body.appendChild(overlay);
        }
        overlay.classList.toggle('active');
    } else {
        sidebar.classList.toggle('collapsed');
    }
}

function toggleUserMenu() {
    const dropdown = document.getElementById('userDropdown');
    if (!dropdown) return;
    dropdown.classList.toggle('active');
}

function toggleNotifications() {
    const dropdown = document.getElementById('notificationDropdown');
    if (!dropdown) return;
    dropdown.classList.toggle('active');
    if (dropdown.classList.contains('active')) {
        loadNotifications();
    }
}

async function loadNotifications() {
    if (!window.realmState?.currentUser) return;
    try {
        const notifications = await window.utils.apiRequest('/api/notifications');
        displayNotifications(notifications);
        updateNotificationCount(notifications.filter((n) => !n.read).length);
    } catch (error) {
        if (error.status !== 401) {
            console.error('Failed to load notifications:', error);
        }
    }
}

function startNotificationPolling() {
    stopNotificationPolling();
    loadNotifications();
    notificationIntervalId = setInterval(loadNotifications, 30000);
}

function stopNotificationPolling() {
    if (notificationIntervalId) {
        clearInterval(notificationIntervalId);
        notificationIntervalId = null;
    }
}

function displayNotifications(notifications) {
    const dropdown = document.getElementById('notificationDropdown');
    if (!dropdown) return;

    const { escapeHtml, formatTimeAgo } = window.utils;

    if (!Array.isArray(notifications) || notifications.length === 0) {
        dropdown.innerHTML = `
            <div class="notification-header">
                <h4>Notifications</h4>
            </div>
            <div class="empty-state">
                <i class="fas fa-bell-slash"></i>
                <p>No notifications yet</p>
            </div>
        `;
        return;
    }

    const hasUnread = notifications.some((n) => !n.read);

    dropdown.innerHTML = `
        <div class="notification-header">
            <h4>Notifications</h4>
            ${hasUnread ? '<button type="button" class="mark-all-read" data-action="mark-all-read">Mark all read</button>' : ''}
        </div>
        <div class="notification-list">
            ${notifications
                .map(
                    (n) => `
                <div class="notification-item ${n.read ? '' : 'unread'}" data-notif-id="${escapeHtml(n.id)}">
                    <div class="notification-title">${escapeHtml(n.title)}</div>
                    <div class="notification-message">${escapeHtml(n.message)}</div>
                    <div class="notification-time">${escapeHtml(formatTimeAgo(n.createdAt))}</div>
                </div>
            `
                )
                .join('')}
        </div>
    `;
}

function updateNotificationCount(count) {
    const counter = document.getElementById('notificationCount');
    if (!counter) return;
    if (count > 0) {
        counter.textContent = count > 99 ? '99+' : String(count);
        counter.classList.add('active');
    } else {
        counter.textContent = '0';
        counter.classList.remove('active');
    }
}

async function markNotificationsRead(payload) {
    try {
        await window.utils.apiRequest('/api/notifications/mark-read', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        await loadNotifications();
        if (window.realmApp?.refreshDashboardStats) {
            window.realmApp.refreshDashboardStats();
        }
    } catch (error) {
        showToast(error.message || 'Failed to mark notifications as read', 'error');
    }
}

function showSettings() {
    const user = window.realmState?.currentUser;
    const prefs = user?.preferences || { theme: 'light', emailNotifications: true, language: 'en' };
    const { escapeHtml } = window.utils;

    const settingsContent = `
        <div class="settings-form">
            <div class="setting-group">
                <label for="themeSelect">Theme Preference</label>
                <select id="themeSelect">
                    <option value="light" ${prefs.theme === 'light' ? 'selected' : ''}>Light</option>
                    <option value="dark" ${prefs.theme === 'dark' ? 'selected' : ''}>Dark</option>
                    <option value="auto" ${prefs.theme === 'auto' ? 'selected' : ''}>Auto (System)</option>
                </select>
            </div>
            <div class="setting-group">
                <label for="emailNotificationsToggle">Email Notifications</label>
                <label class="switch">
                    <input type="checkbox" id="emailNotificationsToggle" ${prefs.emailNotifications !== false ? 'checked' : ''}>
                    <span class="slider"></span>
                </label>
            </div>
            <div class="setting-group">
                <label for="languageSelect">Language</label>
                <select id="languageSelect">
                    <option value="en" ${prefs.language === 'en' ? 'selected' : ''}>English</option>
                    <option value="es" ${prefs.language === 'es' ? 'selected' : ''}>Spanish</option>
                    <option value="fr" ${prefs.language === 'fr' ? 'selected' : ''}>French</option>
                </select>
            </div>
        </div>
    `;

    createModal('Settings', settingsContent, [
        {
            text: 'Save',
            class: 'btn-primary',
            onClick: async (modalId) => {
                const theme = document.getElementById('themeSelect').value;
                const emailNotifications = document.getElementById('emailNotificationsToggle').checked;
                const language = document.getElementById('languageSelect').value;
                try {
                    const res = await window.utils.apiRequest('/api/profile', {
                        method: 'PUT',
                        body: JSON.stringify({
                            preferences: { theme, emailNotifications, language },
                        }),
                    });
                    window.realmState.currentUser = res.user;
                    localStorage.setItem('theme', theme);
                    applyTheme(theme);
                    showToast('Settings saved successfully!', 'success');
                    closeModal(modalId);
                } catch (err) {
                    showToast(err.message || 'Failed to save settings', 'error');
                }
            },
        },
        { text: 'Cancel', class: 'btn-secondary', onClick: (modalId) => closeModal(modalId) },
    ]);
    void escapeHtml;
}

function editProfile() {
    const user = window.realmState?.currentUser;
    if (!user) return;
    const { escapeHtml } = window.utils;

    const profileContent = `
        <form id="editProfileForm" class="edit-profile-form modal-form">
            <div class="form-group">
                <label for="editFullName">Full Name</label>
                <input type="text" id="editFullName" value="${escapeHtml(user.fullName)}" required minlength="2" maxlength="150">
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label for="editCourse">Course</label>
                    <input type="text" id="editCourse" value="${escapeHtml(user.course)}" required>
                </div>
                <div class="form-group">
                    <label for="editBranch">Branch</label>
                    <input type="text" id="editBranch" value="${escapeHtml(user.branch)}" required>
                </div>
            </div>
            <div class="form-group">
                <label for="editYear">Graduation / Batch Year</label>
                <input type="number" id="editYear" value="${escapeHtml(user.year)}" min="1950" max="2100" required>
            </div>
            <div class="form-group">
                <label for="editBio">Bio</label>
                <textarea id="editBio" rows="3" maxlength="1000" placeholder="Tell us about yourself...">${escapeHtml(user.bio || '')}</textarea>
            </div>
            <div class="form-group">
                <label for="editSkills">Skills (comma separated)</label>
                <input type="text" id="editSkills" placeholder="JavaScript, Node.js, PostgreSQL..." value="${escapeHtml((user.skills || []).join(', '))}">
            </div>
            <div class="form-group">
                <label for="editLinkedIn">LinkedIn URL</label>
                <input type="url" id="editLinkedIn" placeholder="https://linkedin.com/in/yourprofile" value="${escapeHtml(user.socialLinks?.linkedin || '')}">
            </div>
            <div class="form-group">
                <label for="editGitHub">GitHub URL</label>
                <input type="url" id="editGitHub" placeholder="https://github.com/yourusername" value="${escapeHtml(user.socialLinks?.github || '')}">
            </div>
        </form>
    `;

    createModal('Edit Profile', profileContent, [
        {
            text: 'Save Changes',
            class: 'btn-primary',
            onClick: async (modalId) => {
                const payload = {
                    fullName: document.getElementById('editFullName').value.trim(),
                    course: document.getElementById('editCourse').value.trim(),
                    branch: document.getElementById('editBranch').value.trim(),
                    year: Number.parseInt(document.getElementById('editYear').value, 10),
                    bio: document.getElementById('editBio').value.trim(),
                    skills: document
                        .getElementById('editSkills')
                        .value.split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    socialLinks: {
                        linkedin: document.getElementById('editLinkedIn').value.trim(),
                        github: document.getElementById('editGitHub').value.trim(),
                    },
                };

                try {
                    const res = await window.utils.apiRequest('/api/profile', {
                        method: 'PUT',
                        body: JSON.stringify(payload),
                    });
                    window.realmState.currentUser = {
                        ...window.realmState.currentUser,
                        ...res.user,
                    };
                    if (window.realmApp?.renderUserProfile) {
                        window.realmApp.renderUserProfile();
                    }
                    showToast('Profile updated successfully!', 'success');
                    closeModal(modalId);
                } catch (err) {
                    showToast(err.message || 'Failed to update profile', 'error');
                }
            },
        },
        { text: 'Cancel', class: 'btn-secondary', onClick: (modalId) => closeModal(modalId) },
    ]);
}

function togglePassword(inputId, buttonEl) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const icon = buttonEl?.querySelector('i');
    if (input.type === 'password') {
        input.type = 'text';
        if (icon) icon.className = 'fas fa-eye-slash';
    } else {
        input.type = 'password';
        if (icon) icon.className = 'fas fa-eye';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initializeTheme();

    // Delegated click handlers for notification dropdown
    const notifDropdown = document.getElementById('notificationDropdown');
    if (notifDropdown) {
        notifDropdown.addEventListener('click', (e) => {
            const markAllBtn = e.target.closest('[data-action="mark-all-read"]');
            if (markAllBtn) {
                markNotificationsRead({ markAll: true });
                return;
            }
            const item = e.target.closest('.notification-item.unread[data-notif-id]');
            if (item) {
                markNotificationsRead({ notificationIds: [item.dataset.notifId] });
            }
        });
    }

    // Close dropdowns on outside click
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.user-menu')) {
            document.getElementById('userDropdown')?.classList.remove('active');
        }
        if (!e.target.closest('.notification-container')) {
            document.getElementById('notificationDropdown')?.classList.remove('active');
        }
        if (!e.target.closest('.search-container')) {
            document.getElementById('searchDropdown')?.classList.remove('active');
        }
    });
});

window.components = {
    createModal,
    closeModal,
    closeAllModals,
    showToast,
    setLoadingState,
    toggleTheme,
    applyTheme,
    toggleSidebar,
    toggleUserMenu,
    toggleNotifications,
    loadNotifications,
    startNotificationPolling,
    stopNotificationPolling,
    showSettings,
    editProfile,
    togglePassword,
};
