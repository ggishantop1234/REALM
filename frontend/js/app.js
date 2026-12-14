// js/app.js - Main REALM SPA Controller

window.realmState = {
    currentUser: null,
    activeTab: 'dashboard',
    eventsPage: 1,
    articlesPage: 1,
    questionsPage: 1,
    adminUsersPage: 1,
};

document.addEventListener('DOMContentLoaded', () => {
    hideLoadingScreen();
    setupEventListeners();
    restoreSession();
});

function hideLoadingScreen() {
    setTimeout(() => {
        const loadingScreen = document.getElementById('loading-screen');
        if (loadingScreen) {
            loadingScreen.classList.add('fade-out');
            setTimeout(() => {
                loadingScreen.style.display = 'none';
            }, 350);
        }
    }, 300);
}

async function restoreSession() {
    try {
        const user = await window.utils.apiRequest('/api/profile');
        if (user.csrfToken) {
            window.utils.setCsrfToken(user.csrfToken);
        }
        window.realmState.currentUser = user;
        showDashboard();
    } catch {
        showAuthPage();
    }
}

function showAuthPage() {
    window.components.stopNotificationPolling();
    window.realmState.currentUser = null;
    document.getElementById('dashboard-page')?.classList.remove('active');
    document.getElementById('auth-page')?.classList.add('active');
    showLoginForm();
}

function showRegisterForm() {
    document.getElementById('login-form')?.classList.remove('active');
    document.getElementById('register-form')?.classList.add('active');
}

function showLoginForm() {
    document.getElementById('register-form')?.classList.remove('active');
    document.getElementById('login-form')?.classList.add('active');
}

function setupEventListeners() {
    // Auth toggles & password visibility
    document.getElementById('showRegister')?.addEventListener('click', (e) => {
        e.preventDefault();
        showRegisterForm();
    });

    document.getElementById('showLogin')?.addEventListener('click', (e) => {
        e.preventDefault();
        showLoginForm();
    });

    document.querySelectorAll('.toggle-password[data-password-target]').forEach((btn) => {
        btn.addEventListener('click', () => {
            window.components.togglePassword(btn.dataset.passwordTarget, btn);
        });
    });

    // Auth forms
    document.getElementById('loginForm')?.addEventListener('submit', handleLogin);
    document.getElementById('registerForm')?.addEventListener('submit', handleRegister);
    document.getElementById('logoutBtn')?.addEventListener('click', (e) => {
        e.preventDefault();
        handleLogout();
    });

    // Navbar & UI controls
    document.getElementById('themeToggleBtn')?.addEventListener('click', window.components.toggleTheme);
    document.getElementById('notificationBtn')?.addEventListener('click', window.components.toggleNotifications);
    document.getElementById('userMenuBtn')?.addEventListener('click', window.components.toggleUserMenu);
    document.getElementById('sidebarToggleBtn')?.addEventListener('click', window.components.toggleSidebar);
    document.getElementById('editProfileBtn')?.addEventListener('click', window.components.editProfile);
    document.getElementById('openSettingsBtn')?.addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('userDropdown')?.classList.remove('active');
        window.components.showSettings();
    });

    // Tab navigation (handles clicks on nested <i> or <span> safely via currentTarget)
    document.querySelectorAll('[data-tab]').forEach((link) => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const tab = e.currentTarget.dataset.tab;
            if (tab) {
                switchTab(tab);
                document.getElementById('userDropdown')?.classList.remove('active');
            }
        });
    });

    // Global Search
    const globalSearch = document.getElementById('globalSearch');
    if (globalSearch) {
        globalSearch.addEventListener(
            'input',
            window.utils.debounce((e) => handleGlobalSearch(e.target.value), 250)
        );
    }

    document.getElementById('searchDropdown')?.addEventListener('click', (e) => {
        const resultEl = e.target.closest('[data-jump-tab]');
        if (!resultEl) return;
        const targetTab = resultEl.dataset.jumpTab;
        document.getElementById('searchDropdown')?.classList.remove('active');
        if (targetTab) switchTab(targetTab);
    });

    // Content forms
    document.getElementById('hostEventForm')?.addEventListener('submit', handleCreateEvent);
    document.getElementById('writeArticleForm')?.addEventListener('submit', handleWriteArticle);
    document.getElementById('questionForm')?.addEventListener('submit', handleAskQuestion);
    document.getElementById('officeHoursForm')?.addEventListener('submit', handleCreateOfficeHours);
    document.getElementById('adminNotifyForm')?.addEventListener('submit', handleAdminBroadcast);

    // Q&A form toggle & filters
    document.getElementById('askQuestionBtn')?.addEventListener('click', () => {
        document.getElementById('askQuestionForm')?.classList.remove('is-hidden');
    });
    document.getElementById('cancelQuestion')?.addEventListener('click', () => {
        document.getElementById('askQuestionForm')?.classList.add('is-hidden');
        document.getElementById('questionForm')?.reset();
    });
    document.getElementById('qaSearchInput')?.addEventListener(
        'input',
        window.utils.debounce(() => loadQuestions(1), 250)
    );
    document.getElementById('qaUnansweredOnly')?.addEventListener('change', () => loadQuestions(1));

    // Events filters
    document.getElementById('toggleEventFiltersBtn')?.addEventListener('click', () => {
        document.getElementById('eventsFilters')?.classList.toggle('is-open');
    });
    document.getElementById('applyEventFiltersBtn')?.addEventListener('click', () => {
        document.getElementById('eventsFilters')?.classList.remove('is-open');
        loadEvents(1);
    });
    document.getElementById('clearEventFiltersBtn')?.addEventListener('click', () => {
        document.getElementById('eventSearchInput').value = '';
        document.getElementById('eventTypeFilter').value = '';
        document.getElementById('eventDateFrom').value = '';
        document.getElementById('eventDateTo').value = '';
        document.getElementById('eventsFilters')?.classList.remove('is-open');
        loadEvents(1);
    });
    document.getElementById('eventTypeFilter')?.addEventListener('change', () => loadEvents(1));
    document.getElementById('eventSearchInput')?.addEventListener(
        'input',
        window.utils.debounce(() => loadEvents(1), 250)
    );

    // Article filters
    document.getElementById('articleSearchInput')?.addEventListener(
        'input',
        window.utils.debounce(() => loadArticles(1), 250)
    );
    document.getElementById('articleTagFilter')?.addEventListener(
        'input',
        window.utils.debounce(() => loadArticles(1), 250)
    );

    // Mentorship / Network searches & office hours refresh
    document.getElementById('mentorSearchInput')?.addEventListener(
        'input',
        window.utils.debounce(() => loadMentorshipTab(), 250)
    );
    document.getElementById('networkSearchInput')?.addEventListener(
        'input',
        window.utils.debounce(() => loadAlumniNetwork(), 250)
    );
    document.getElementById('refreshStudentOfficeHoursBtn')?.addEventListener('click', loadStudentOfficeHours);

    // Admin filters & health refresh
    document.getElementById('adminUserSearch')?.addEventListener(
        'input',
        window.utils.debounce(() => loadAdminUsers(1), 250)
    );
    document.getElementById('adminUserTypeFilter')?.addEventListener('change', () => loadAdminUsers(1));
    document.getElementById('adminUserVerifiedFilter')?.addEventListener('change', () => loadAdminUsers(1));
    document.getElementById('refreshHealthBtn')?.addEventListener('click', loadAdminHealth);

    // Delegated click handlers for dynamic lists
    setupDelegatedListHandlers();
}

function setupDelegatedListHandlers() {
    document.getElementById('quickActionGrid')?.addEventListener('click', (e) => {
        const card = e.target.closest('[data-jump-tab]');
        if (card) switchTab(card.dataset.jumpTab);
    });

    document.getElementById('eventsList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const { action, id } = btn.dataset;
        if (action === 'register-event') registerForEvent(id);
        if (action === 'unregister-event') unregisterFromEvent(id);
        if (action === 'view-event') openEventModal(id);
    });

    document.getElementById('myEventsList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const { action, id } = btn.dataset;
        if (action === 'view-event') openEventModal(id);
        if (action === 'edit-event') openEditEventModal(id);
        if (action === 'delete-event') deleteEvent(id, loadMyEvents);
    });

    document.getElementById('articlesList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const { action, id } = btn.dataset;
        if (action === 'read-article') openArticleModal(id);
        if (action === 'like-article') toggleArticleLike(id, () => loadArticles(window.realmState.articlesPage));
    });

    document.getElementById('myArticlesList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const { action, id } = btn.dataset;
        if (action === 'read-article') openArticleModal(id);
        if (action === 'delete-article') deleteArticle(id, loadMyArticles);
    });

    document.getElementById('questionsList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const { action, id } = btn.dataset;
        if (action === 'view-question') openQuestionModal(id);
        if (action === 'delete-question') deleteQuestion(id, () => loadQuestions(window.realmState.questionsPage));
    });

    document.getElementById('mentorshipAlumniList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action="request-mentorship"]');
        if (btn) openMentorshipRequestModal(btn.dataset.id, btn.dataset.name);
    });

    document.getElementById('alumniNetworkList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action="request-mentorship"]');
        if (btn) openMentorshipRequestModal(btn.dataset.id, btn.dataset.name);
    });

    document.getElementById('studentOfficeHoursList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action="book-slot"]');
        if (btn) openBookSlotModal(btn.dataset.id, btn.dataset.summary);
    });

    document.getElementById('alumniOfficeHoursList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action="delete-slot"]');
        if (btn) deleteOfficeHourSlot(btn.dataset.id);
    });

    document.getElementById('alumniMentorshipList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action="respond-mentorship"]');
        if (btn) respondToMentorship(btn.dataset.id, btn.dataset.status);
    });

    document.getElementById('adminUsersList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const { action, id, name } = btn.dataset;
        if (action === 'verify-user') verifyUser(id);
        if (action === 'delete-user') confirmDeleteUser(id, name);
    });

    document.getElementById('adminEventsList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        if (btn.dataset.action === 'delete-event') deleteEvent(btn.dataset.id, loadAdminEvents);
        if (btn.dataset.action === 'view-event') openEventModal(btn.dataset.id);
    });

    document.getElementById('adminArticlesList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        if (btn.dataset.action === 'delete-article') deleteArticle(btn.dataset.id, loadAdminContent);
        if (btn.dataset.action === 'read-article') openArticleModal(btn.dataset.id);
    });

    document.getElementById('adminQuestionsList')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        if (btn.dataset.action === 'delete-question') deleteQuestion(btn.dataset.id, loadAdminContent);
        if (btn.dataset.action === 'view-question') openQuestionModal(btn.dataset.id);
    });
}

// ── AUTHENTICATION ──
async function handleLogin(e) {
    e.preventDefault();
    const btn = document.getElementById('loginSubmitBtn');
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const rememberMe = Boolean(document.getElementById('rememberMe')?.checked);

    window.components.setLoadingState(btn, true);
    try {
        const data = await window.utils.apiRequest('/api/login', {
            method: 'POST',
            body: JSON.stringify({ email, password, rememberMe }),
        });

        window.utils.setCsrfToken(data.csrfToken);
        window.realmState.currentUser = data.user;
        document.getElementById('loginForm').reset();
        showDashboard();
        window.components.showToast('Login successful!', 'success');
    } catch (error) {
        showAuthAlert(error.message || 'Login failed', 'error');
    } finally {
        window.components.setLoadingState(btn, false);
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const btn = document.getElementById('registerSubmitBtn');
    const password = document.getElementById('regPassword').value;
    const pwdValidation = window.utils.validatePassword(password);
    if (!pwdValidation.isValid) {
        showAuthAlert(pwdValidation.errors[0], 'error');
        return;
    }

    const formData = {
        fullName: document.getElementById('regFullName').value.trim(),
        email: document.getElementById('regEmail').value.trim(),
        password,
        userType: document.getElementById('regUserType').value,
        course: document.getElementById('regCourse').value.trim(),
        branch: document.getElementById('regBranch').value.trim(),
        year: Number.parseInt(document.getElementById('regYear').value, 10),
        enrollmentNumber: document.getElementById('regEnrollment').value.trim(),
    };

    window.components.setLoadingState(btn, true);
    try {
        await window.utils.apiRequest('/api/register', {
            method: 'POST',
            body: JSON.stringify(formData),
        });

        document.getElementById('registerForm').reset();
        showLoginForm();
        showAuthAlert('Account created successfully! Please sign in.', 'success');
    } catch (error) {
        showAuthAlert(error.message || 'Registration failed', 'error');
    } finally {
        window.components.setLoadingState(btn, false);
    }
}

async function handleLogout() {
    try {
        await window.utils.apiRequest('/api/logout', { method: 'POST' });
    } catch {
        // Proceed with client state clear regardless
    }
    window.utils.setCsrfToken(null);
    showAuthPage();
    window.components.showToast('Logged out successfully', 'success');
}

function showAuthAlert(message, type) {
    document.querySelectorAll('#auth-page .alert').forEach((el) => el.remove());
    const alert = document.createElement('div');
    alert.className = `alert ${type}`;
    alert.textContent = message;

    const activeForm = document.querySelector('.auth-form.active');
    if (activeForm) {
        activeForm.insertBefore(alert, activeForm.firstChild);
        setTimeout(() => alert.remove(), 5000);
    }
}

// ── DASHBOARD & NAVIGATION ──
function showDashboard() {
    const user = window.realmState.currentUser;
    if (!user) return;

    document.getElementById('auth-page')?.classList.remove('active');
    document.getElementById('dashboard-page')?.classList.add('active');

    if (user.preferences?.theme) {
        localStorage.setItem('theme', user.preferences.theme);
        window.components.applyTheme(user.preferences.theme);
    }

    const avatarUri = window.utils.generateAvatarDataUri(user.fullName);
    const navAvatar = document.getElementById('userAvatarImg');
    if (navAvatar) navAvatar.src = avatarUri;
    document.getElementById('userName').textContent = user.fullName;

    const studentLinks = document.getElementById('student-links');
    const alumniLinks = document.getElementById('alumni-links');
    const adminLinks = document.getElementById('admin-links');

    studentLinks.style.display = user.userType === 'student' ? 'block' : 'none';
    alumniLinks.style.display = user.userType === 'alumni' ? 'block' : 'none';
    adminLinks.style.display = user.userType === 'admin' ? 'block' : 'none';

    renderQuickActions();
    renderUserProfile();
    switchTab('dashboard');
    window.components.startNotificationPolling();
}

function switchTab(tabName) {
    const targetPanel = document.getElementById(`${tabName}-tab`);
    if (!targetPanel) return;

    window.realmState.activeTab = tabName;
    document.querySelectorAll('.tab-content').forEach((tab) => tab.classList.remove('active'));
    document.querySelectorAll('[data-tab]').forEach((link) => link.classList.remove('active'));

    targetPanel.classList.add('active');
    document.querySelectorAll(`[data-tab="${tabName}"]`).forEach((link) => link.classList.add('active'));

    switch (tabName) {
        case 'dashboard':
            refreshDashboardStats();
            loadRecentActivities();
            break;
        case 'profile':
            refreshProfile();
            break;
        case 'events':
            loadEvents(1);
            break;
        case 'articles':
            loadArticles(1);
            break;
        case 'qa':
            loadQuestions(1);
            break;
        case 'mentorship':
            loadMentorshipTab();
            break;
        case 'office-hours-student':
            loadStudentOfficeHours();
            break;
        case 'network':
            loadAlumniNetwork();
            break;
        case 'office-hours':
            loadAlumniOfficeHours();
            break;
        case 'my-events':
            loadMyEvents();
            break;
        case 'write-article':
            loadMyArticles();
            break;
        case 'mentorship-manage':
            loadAlumniMentorship();
            break;
        case 'admin-overview':
            loadAdminOverview();
            break;
        case 'admin-users':
            loadAdminUsers(1);
            break;
        case 'admin-events':
            loadAdminEvents();
            break;
        case 'admin-content':
            loadAdminContent();
            break;
        case 'admin-analytics':
            loadAdminAnalytics();
            break;
        case 'admin-settings':
            loadAdminHealth();
            break;
    }
}

async function refreshDashboardStats() {
    const statsGrid = document.getElementById('statsGrid');
    if (!statsGrid) return;
    try {
        const stats = await window.utils.apiRequest('/api/dashboard/stats');
        const { escapeHtml } = window.utils;
        statsGrid.innerHTML = Object.entries(stats)
            .map(
                ([label, value]) => `
            <div class="stat-card">
                <span class="stat-number">${escapeHtml(value)}</span>
                <div class="stat-label">${escapeHtml(label)}</div>
            </div>
        `
            )
            .join('');
    } catch (error) {
        statsGrid.innerHTML = `<div class="error-state"><p>${window.utils.escapeHtml(error.message)}</p></div>`;
    }
}

function renderQuickActions() {
    const grid = document.getElementById('quickActionGrid');
    if (!grid || !window.realmState.currentUser) return;
    const role = window.realmState.currentUser.userType;

    const actionsByRole = {
        student: [
            { tab: 'events', icon: 'fa-calendar', title: 'Browse Events', desc: 'Discover upcoming workshops and sessions' },
            { tab: 'mentorship', icon: 'fa-handshake', title: 'Find a Mentor', desc: 'Request guidance from verified alumni' },
            { tab: 'qa', icon: 'fa-question-circle', title: 'Ask a Question', desc: 'Get answers from peers and alumni' },
            { tab: 'office-hours-student', icon: 'fa-clock', title: 'Book Office Hours', desc: 'Reserve 1-on-1 alumni advising slots' },
        ],
        alumni: [
            { tab: 'office-hours', icon: 'fa-clock', title: 'Set Office Hours', desc: 'Open mentoring availability for students' },
            { tab: 'host-events', icon: 'fa-plus-circle', title: 'Host an Event', desc: 'Create workshops, webinars, or AMAs' },
            { tab: 'write-article', icon: 'fa-edit', title: 'Write an Article', desc: 'Share industry insights and career guides' },
            { tab: 'mentorship-manage', icon: 'fa-handshake', title: 'Mentorship Inbox', desc: 'Review and respond to student requests' },
        ],
        admin: [
            { tab: 'admin-users', icon: 'fa-users-cog', title: 'Verify Accounts', desc: 'Review and verify student & alumni accounts' },
            { tab: 'admin-overview', icon: 'fa-bullhorn', title: 'Send Announcement', desc: 'Broadcast platform notifications' },
            { tab: 'admin-events', icon: 'fa-calendar-alt', title: 'Manage Events', desc: 'Oversee active community events' },
            { tab: 'admin-analytics', icon: 'fa-chart-bar', title: 'View Analytics', desc: 'Inspect platform growth and activity' },
        ],
    };

    const actions = actionsByRole[role] || actionsByRole.student;
    const { escapeHtml } = window.utils;
    grid.innerHTML = actions
        .map(
            (a) => `
        <button type="button" class="action-card" data-jump-tab="${escapeHtml(a.tab)}">
            <i class="fas ${escapeHtml(a.icon)}"></i>
            <h4>${escapeHtml(a.title)}</h4>
            <p>${escapeHtml(a.desc)}</p>
        </button>
    `
        )
        .join('');
}

async function loadRecentActivities() {
    const container = document.getElementById('recentActivities');
    if (!container) return;
    const { escapeHtml, formatTimeAgo } = window.utils;
    try {
        const activities = await window.utils.apiRequest('/api/dashboard/activities');
        if (!activities.length) {
            container.innerHTML = '<div class="empty-state"><p>No recent activity yet.</p></div>';
            return;
        }
        const iconMap = {
            event: 'fa-calendar',
            article: 'fa-newspaper',
            question: 'fa-question-circle',
            mentorship: 'fa-handshake',
        };
        container.innerHTML = activities
            .map(
                (act) => `
            <div class="activity-item">
                <div class="activity-icon ${escapeHtml(act.type)}">
                    <i class="fas ${iconMap[act.type] || 'fa-bell'}"></i>
                </div>
                <div class="activity-content">
                    <div class="activity-title">${escapeHtml(act.title)}</div>
                    <div class="activity-description">${escapeHtml(act.description)}</div>
                </div>
                <div class="activity-time">${escapeHtml(formatTimeAgo(act.time))}</div>
            </div>
        `
            )
            .join('');
    } catch (error) {
        container.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

// ── GLOBAL SEARCH ──
async function handleGlobalSearch(query) {
    const dropdown = document.getElementById('searchDropdown');
    if (!dropdown) return;
    const trimmed = String(query || '').trim();
    if (trimmed.length < 2) {
        dropdown.classList.remove('active');
        dropdown.innerHTML = '';
        return;
    }

    try {
        const res = await window.utils.apiRequest(`/api/search?q=${encodeURIComponent(trimmed)}`);
        const { escapeHtml } = window.utils;
        const groups = [
            { label: 'Events', tab: 'events', items: res.events, sub: (i) => `${i.date} · ${i.type}` },
            { label: 'Articles', tab: 'articles', items: res.articles, sub: (i) => `By ${i.authorName}` },
            { label: 'Questions', tab: 'qa', items: res.questions, sub: (i) => `Asked by ${i.askedByName}` },
            { label: 'Verified Alumni', tab: 'network', items: res.alumni, nameKey: 'fullName', sub: (i) => `${i.course} · ${i.branch}` },
        ];

        const sectionsHtml = groups
            .filter((g) => Array.isArray(g.items) && g.items.length > 0)
            .map(
                (g) => `
                <div class="search-result-group">
                    <div class="search-group-label">${escapeHtml(g.label)}</div>
                    ${g.items
                        .map(
                            (item) => `
                        <div class="search-result" data-jump-tab="${escapeHtml(g.tab)}">
                            <div class="result-title">${escapeHtml(item[g.nameKey || 'title'])}</div>
                            <div class="result-subtitle">${escapeHtml(g.sub(item))}</div>
                        </div>
                    `
                        )
                        .join('')}
                </div>
            `
            )
            .join('');

        dropdown.innerHTML = sectionsHtml || '<div class="search-result"><div class="result-title">No matching results</div></div>';
        dropdown.classList.add('active');
    } catch {
        dropdown.classList.remove('active');
    }
}

// ── PROFILE ──
async function refreshProfile() {
    try {
        const profile = await window.utils.apiRequest('/api/profile');
        window.realmState.currentUser = profile;
        renderUserProfile();
    } catch (error) {
        window.components.showToast(error.message || 'Failed to refresh profile', 'error');
    }
}

function renderUserProfile() {
    const user = window.realmState.currentUser;
    if (!user) return;
    const { escapeHtml, sanitizeUrl, capitalizeFirst, formatDate } = window.utils;

    const avatarUri = window.utils.generateAvatarDataUri(user.fullName);
    const profileImg = document.getElementById('profileImage');
    if (profileImg) profileImg.src = avatarUri;
    const navAvatar = document.getElementById('userAvatarImg');
    if (navAvatar) navAvatar.src = avatarUri;

    document.getElementById('userName').textContent = user.fullName;
    document.getElementById('profileFullName').textContent = user.fullName;
    document.getElementById('profileRole').textContent = `${capitalizeFirst(user.userType)} · ${user.course} (${user.branch})`;

    const verEl = document.getElementById('verificationStatus');
    if (verEl) {
        verEl.innerHTML = `<span class="status-badge ${user.verified ? 'status-verified' : 'status-pending'}">${user.verified ? 'Verified Account' : 'Pending Verification'}</span>`;
    }

    document.getElementById('profileStatEvents').textContent = String(user.stats?.eventsRegistered ?? 0);
    document.getElementById('profileStatConnections').textContent = String(user.stats?.connections ?? 0);
    document.getElementById('memberSince').textContent = formatDate(user.createdAt);

    const profileContainer = document.getElementById('profileContainer');
    if (!profileContainer) return;

    const linkedinUrl = sanitizeUrl(user.socialLinks?.linkedin);
    const githubUrl = sanitizeUrl(user.socialLinks?.github);

    profileContainer.innerHTML = `
        <div class="profile-field"><label>Full Name</label><div class="value">${escapeHtml(user.fullName)}</div></div>
        <div class="profile-field"><label>Email</label><div class="value">${escapeHtml(user.email)}</div></div>
        <div class="profile-field"><label>User Type</label><div class="value">${escapeHtml(capitalizeFirst(user.userType))}</div></div>
        <div class="profile-field"><label>Course &amp; Branch</label><div class="value">${escapeHtml(user.course)} — ${escapeHtml(user.branch)}</div></div>
        <div class="profile-field"><label>Batch / Year</label><div class="value">${escapeHtml(user.year)}</div></div>
        <div class="profile-field"><label>Enrollment Number</label><div class="value">${escapeHtml(user.enrollmentNumber)}</div></div>
        <div class="profile-field"><label>Bio</label><div class="value">${user.bio ? escapeHtml(user.bio) : '<span class="text-muted">No bio added yet.</span>'}</div></div>
        <div class="profile-field"><label>Skills</label><div class="value">${
            Array.isArray(user.skills) && user.skills.length
                ? user.skills.map((s) => `<span class="tag">${escapeHtml(s)}</span>`).join(' ')
                : '<span class="text-muted">No skills listed.</span>'
        }</div></div>
        <div class="profile-field"><label>Social Links</label><div class="value">${
            linkedinUrl || githubUrl
                ? [
                      linkedinUrl ? `<a href="${escapeHtml(linkedinUrl)}" target="_blank" rel="noopener noreferrer">LinkedIn</a>` : '',
                      githubUrl ? `<a href="${escapeHtml(githubUrl)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : '',
                  ]
                      .filter(Boolean)
                      .join(' · ')
                : '<span class="text-muted">None linked.</span>'
        }</div></div>
    `;
}

// ── PAGINATION HELPER ──
function renderPagination(containerId, currentPage, totalPages, onPageChange) {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (totalPages <= 1) {
        container.innerHTML = '';
        return;
    }

    container.innerHTML = '';
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'btn btn-sm btn-secondary';
    prevBtn.textContent = 'Previous';
    prevBtn.disabled = currentPage <= 1;
    prevBtn.addEventListener('click', () => onPageChange(currentPage - 1));

    const info = document.createElement('span');
    info.className = 'pagination-info';
    info.textContent = `Page ${currentPage} of ${totalPages}`;

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-sm btn-secondary';
    nextBtn.textContent = 'Next';
    nextBtn.disabled = currentPage >= totalPages;
    nextBtn.addEventListener('click', () => onPageChange(currentPage + 1));

    container.append(prevBtn, info, nextBtn);
}

// ── EVENTS ──
async function loadEvents(page = 1) {
    const listEl = document.getElementById('eventsList');
    if (!listEl) return;
    window.realmState.eventsPage = page;
    listEl.innerHTML = '<div class="empty-state"><p>Loading events...</p></div>';

    const params = new URLSearchParams({ page: String(page), limit: '12' });
    const search = document.getElementById('eventSearchInput')?.value.trim();
    const type = document.getElementById('eventTypeFilter')?.value;
    const dateFrom = document.getElementById('eventDateFrom')?.value;
    const dateTo = document.getElementById('eventDateTo')?.value;

    if (search) params.set('search', search);
    if (type) params.set('type', type);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);

    try {
        const res = await window.utils.apiRequest(`/api/events?${params.toString()}`);
        displayEvents(res.data || []);
        renderPagination('eventsPagination', res.page || 1, res.pages || 1, loadEvents);
    } catch (error) {
        listEl.innerHTML = `<div class="error-state"><p>${window.utils.escapeHtml(error.message)}</p></div>`;
    }
}

function displayEvents(events) {
    const listEl = document.getElementById('eventsList');
    if (!listEl) return;
    const { escapeHtml, formatTime } = window.utils;
    const uid = window.realmState.currentUser?.id;

    if (!events.length) {
        listEl.innerHTML = '<div class="empty-state"><i class="fas fa-calendar-times"></i><p>No matching events found.</p></div>';
        return;
    }

    listEl.innerHTML = events
        .map((ev) => {
            const participants = Array.isArray(ev.participants) ? ev.participants : [];
            const isRegistered = uid && participants.includes(uid);
            const isFull = participants.length >= ev.maxParticipants;
            return `
            <div class="content-card event-card">
                <div class="event-content">
                    <span class="event-type">${escapeHtml(ev.type)}</span>
                    <h3 class="event-title">${escapeHtml(ev.title)}</h3>
                    <p class="event-description">${escapeHtml(ev.description)}</p>
                    <div class="content-meta">
                        <span><i class="fas fa-calendar"></i> ${escapeHtml(ev.date)} at ${escapeHtml(formatTime(ev.time))}</span>
                        <span><i class="fas fa-map-marker-alt"></i> ${escapeHtml(ev.location)}</span>
                        <span class="participants-count"><i class="fas fa-users"></i> ${participants.length}/${escapeHtml(ev.maxParticipants)}</span>
                    </div>
                    ${
                        Array.isArray(ev.tags) && ev.tags.length
                            ? `<div class="content-tags">${ev.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>`
                            : ''
                    }
                    <div class="content-actions">
                        <button type="button" class="btn-sm btn-secondary" data-action="view-event" data-id="${escapeHtml(ev.id)}">Details</button>
                        ${
                            isRegistered
                                ? `<button type="button" class="btn-sm btn-warning" data-action="unregister-event" data-id="${escapeHtml(ev.id)}">Cancel Registration</button>`
                                : `<button type="button" class="btn-sm btn-primary" data-action="register-event" data-id="${escapeHtml(ev.id)}" ${isFull ? 'disabled' : ''}>${isFull ? 'Event Full' : 'Register'}</button>`
                        }
                    </div>
                </div>
            </div>
        `;
        })
        .join('');
}

async function openEventModal(eventId) {
    try {
        const ev = await window.utils.apiRequest(`/api/events/${encodeURIComponent(eventId)}`);
        const { escapeHtml, formatTime } = window.utils;
        const pDetails = Array.isArray(ev.participantDetails)
            ? `<hr><h4>Registered Participants (${ev.participantDetails.length})</h4>
               <ul class="simple-list">${
                   ev.participantDetails.length
                       ? ev.participantDetails
                             .map((p) => `<li>${escapeHtml(p.fullName)} (${escapeHtml(p.course)} · ${escapeHtml(p.branch)})</li>`)
                             .join('')
                       : '<li>No participants yet.</li>'
               }</ul>`
            : '';
        const html = `
            <p><strong>Type:</strong> ${escapeHtml(ev.type)} | <strong>Status:</strong> ${escapeHtml(ev.status)}</p>
            <p><strong>When:</strong> ${escapeHtml(ev.date)} at ${escapeHtml(formatTime(ev.time))}</p>
            <p><strong>Location:</strong> ${escapeHtml(ev.location)}</p>
            <p><strong>Hosted by:</strong> ${escapeHtml(ev.createdByName)}</p>
            <p><strong>Capacity:</strong> ${(ev.participants || []).length}/${escapeHtml(ev.maxParticipants)}</p>
            <hr>
            <p>${escapeHtml(ev.description)}</p>
            ${pDetails}
        `;
        window.components.createModal(ev.title, html, [
            { text: 'Close', class: 'btn-secondary', onClick: (mid) => window.components.closeModal(mid) },
        ]);
    } catch (error) {
        window.components.showToast(error.message || 'Failed to load event details', 'error');
    }
}

async function registerForEvent(eventId) {
    try {
        await window.utils.apiRequest(`/api/events/${encodeURIComponent(eventId)}/register`, {
            method: 'POST',
        });
        window.components.showToast('Successfully registered for event!', 'success');
        loadEvents(window.realmState.eventsPage);
        refreshDashboardStats();
    } catch (error) {
        window.components.showToast(error.message || 'Failed to register', 'error');
    }
}

async function unregisterFromEvent(eventId) {
    try {
        await window.utils.apiRequest(`/api/events/${encodeURIComponent(eventId)}/unregister`, {
            method: 'POST',
        });
        window.components.showToast('Registration cancelled', 'info');
        loadEvents(window.realmState.eventsPage);
        refreshDashboardStats();
    } catch (error) {
        window.components.showToast(error.message || 'Failed to unregister', 'error');
    }
}

async function handleCreateEvent(e) {
    e.preventDefault();
    const payload = {
        title: document.getElementById('eventTitle').value.trim(),
        description: document.getElementById('eventDescription').value.trim(),
        date: document.getElementById('eventDate').value,
        time: document.getElementById('eventTime').value,
        type: document.getElementById('eventType').value,
        maxParticipants: Number.parseInt(document.getElementById('maxParticipants').value, 10),
        location: document.getElementById('eventLocation').value.trim() || 'Virtual',
        tags: document.getElementById('eventTags').value,
    };

    try {
        await window.utils.apiRequest('/api/events', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        document.getElementById('hostEventForm').reset();
        window.components.showToast('Event created successfully!', 'success');
        switchTab('my-events');
    } catch (error) {
        window.components.showToast(error.message || 'Failed to create event', 'error');
    }
}

async function loadMyEvents() {
    const listEl = document.getElementById('myEventsList');
    if (!listEl) return;
    const { escapeHtml, formatTime } = window.utils;
    listEl.innerHTML = '<div class="empty-state"><p>Loading your events...</p></div>';

    try {
        const events = await window.utils.apiRequest('/api/my-events');
        if (!events.length) {
            listEl.innerHTML = '<div class="empty-state"><p>You have not hosted any events yet.</p></div>';
            return;
        }
        listEl.innerHTML = events
            .map(
                (ev) => `
            <div class="content-card">
                <span class="event-type">${escapeHtml(ev.type)} · ${escapeHtml(ev.status)}</span>
                <h3>${escapeHtml(ev.title)}</h3>
                <p>${escapeHtml(ev.description)}</p>
                <div class="content-meta">
                    <span><i class="fas fa-calendar"></i> ${escapeHtml(ev.date)} ${escapeHtml(formatTime(ev.time))}</span>
                    <span><i class="fas fa-users"></i> ${(ev.participants || []).length}/${escapeHtml(ev.maxParticipants)}</span>
                </div>
                <div class="content-actions">
                    <button type="button" class="btn-sm btn-secondary" data-action="view-event" data-id="${escapeHtml(ev.id)}">Participants</button>
                    <button type="button" class="btn-sm btn-primary" data-action="edit-event" data-id="${escapeHtml(ev.id)}">Edit</button>
                    <button type="button" class="btn-sm btn-danger" data-action="delete-event" data-id="${escapeHtml(ev.id)}">Delete</button>
                </div>
            </div>
        `
            )
            .join('');
    } catch (error) {
        listEl.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

async function openEditEventModal(eventId) {
    try {
        const ev = await window.utils.apiRequest(`/api/events/${encodeURIComponent(eventId)}`);
        const { escapeHtml } = window.utils;
        const html = `
            <div class="modal-form">
                <div class="form-group"><label>Title</label><input id="editEvTitle" value="${escapeHtml(ev.title)}" required></div>
                <div class="form-group"><label>Description</label><textarea id="editEvDesc" rows="3" required>${escapeHtml(ev.description)}</textarea></div>
                <div class="form-row">
                    <div class="form-group"><label>Date</label><input type="date" id="editEvDate" value="${escapeHtml(ev.date)}" required></div>
                    <div class="form-group"><label>Time</label><input type="time" id="editEvTime" value="${escapeHtml(ev.time)}" required></div>
                </div>
                <div class="form-row">
                    <div class="form-group"><label>Max Participants</label><input type="number" id="editEvMax" value="${escapeHtml(ev.maxParticipants)}" min="1"></div>
                    <div class="form-group"><label>Status</label>
                        <select id="editEvStatus">
                            <option value="active" ${ev.status === 'active' ? 'selected' : ''}>Active</option>
                            <option value="completed" ${ev.status === 'completed' ? 'selected' : ''}>Completed</option>
                            <option value="cancelled" ${ev.status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
                        </select>
                    </div>
                </div>
                <div class="form-group"><label>Location</label><input id="editEvLocation" value="${escapeHtml(ev.location)}"></div>
            </div>
        `;
        window.components.createModal('Edit Event', html, [
            {
                text: 'Save',
                class: 'btn-primary',
                onClick: async (mid) => {
                    try {
                        await window.utils.apiRequest(`/api/events/${encodeURIComponent(eventId)}`, {
                            method: 'PUT',
                            body: JSON.stringify({
                                title: document.getElementById('editEvTitle').value.trim(),
                                description: document.getElementById('editEvDesc').value.trim(),
                                date: document.getElementById('editEvDate').value,
                                time: document.getElementById('editEvTime').value,
                                maxParticipants: Number.parseInt(document.getElementById('editEvMax').value, 10),
                                status: document.getElementById('editEvStatus').value,
                                location: document.getElementById('editEvLocation').value.trim(),
                            }),
                        });
                        window.components.showToast('Event updated', 'success');
                        window.components.closeModal(mid);
                        loadMyEvents();
                    } catch (err) {
                        window.components.showToast(err.message, 'error');
                    }
                },
            },
            { text: 'Cancel', class: 'btn-secondary', onClick: (mid) => window.components.closeModal(mid) },
        ]);
    } catch (error) {
        window.components.showToast(error.message, 'error');
    }
}

async function deleteEvent(eventId, reloadFn) {
    try {
        await window.utils.apiRequest(`/api/events/${encodeURIComponent(eventId)}`, { method: 'DELETE' });
        window.components.showToast('Event deleted', 'success');
        if (reloadFn) reloadFn();
    } catch (error) {
        window.components.showToast(error.message || 'Failed to delete event', 'error');
    }
}

// ── ARTICLES ──
async function handleWriteArticle(e) {
    e.preventDefault();
    const payload = {
        title: document.getElementById('articleTitle').value.trim(),
        content: document.getElementById('articleContent').value.trim(),
        tags: document.getElementById('articleTags').value,
    };

    try {
        await window.utils.apiRequest('/api/articles', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        document.getElementById('writeArticleForm').reset();
        window.components.showToast('Article published successfully!', 'success');
        loadMyArticles();
    } catch (error) {
        window.components.showToast(error.message || 'Failed to publish article', 'error');
    }
}

async function loadArticles(page = 1) {
    const listEl = document.getElementById('articlesList');
    if (!listEl) return;
    window.realmState.articlesPage = page;
    listEl.innerHTML = '<div class="empty-state"><p>Loading articles...</p></div>';

    const params = new URLSearchParams({ page: String(page), limit: '10' });
    const search = document.getElementById('articleSearchInput')?.value.trim();
    const tag = document.getElementById('articleTagFilter')?.value.trim();
    if (search) params.set('search', search);
    if (tag) params.set('tag', tag);

    try {
        const res = await window.utils.apiRequest(`/api/articles?${params.toString()}`);
        displayArticles(res.data || []);
        renderPagination('articlesPagination', res.page || 1, res.pages || 1, loadArticles);
    } catch (error) {
        listEl.innerHTML = `<div class="error-state"><p>${window.utils.escapeHtml(error.message)}</p></div>`;
    }
}

function displayArticles(articles) {
    const listEl = document.getElementById('articlesList');
    if (!listEl) return;
    const { escapeHtml, truncateText } = window.utils;

    if (!articles.length) {
        listEl.innerHTML = '<div class="empty-state"><i class="fas fa-newspaper"></i><p>No articles found.</p></div>';
        return;
    }

    listEl.innerHTML = articles
        .map(
            (art) => `
        <div class="content-card">
            <h3>${escapeHtml(art.title)}</h3>
            <p>${escapeHtml(truncateText(art.content, 220))}</p>
            <div class="content-meta">
                <span><i class="fas fa-user"></i> ${escapeHtml(art.authorName)}</span>
                <span><i class="fas fa-calendar"></i> ${escapeHtml(new Date(art.createdAt).toLocaleDateString())}</span>
                <span><i class="fas fa-clock"></i> ${escapeHtml(art.readTime)} min read</span>
                <span><i class="fas fa-eye"></i> ${escapeHtml(art.views)} views</span>
                <span><i class="fas fa-comment"></i> ${(art.comments || []).length} comments</span>
            </div>
            ${
                Array.isArray(art.tags) && art.tags.length
                    ? `<div class="content-tags">${art.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>`
                    : ''
            }
            <div class="content-actions">
                <button type="button" class="btn-sm btn-primary" data-action="read-article" data-id="${escapeHtml(art.id)}">Read &amp; Discuss</button>
                <button type="button" class="btn-sm ${art.liked ? 'btn-success' : 'btn-secondary'}" data-action="like-article" data-id="${escapeHtml(art.id)}">
                    <i class="fas fa-thumbs-up"></i> ${escapeHtml(art.likes)}
                </button>
            </div>
        </div>
    `
        )
        .join('');
}

async function loadMyArticles() {
    const listEl = document.getElementById('myArticlesList');
    if (!listEl || !window.realmState.currentUser) return;
    const { escapeHtml, truncateText } = window.utils;

    try {
        const res = await window.utils.apiRequest(
            `/api/articles?authorId=${encodeURIComponent(window.realmState.currentUser.id)}&limit=50`
        );
        const articles = res.data || [];
        if (!articles.length) {
            listEl.innerHTML = '<div class="empty-state"><p>You have not published any articles yet.</p></div>';
            return;
        }
        listEl.innerHTML = articles
            .map(
                (art) => `
            <div class="content-card">
                <h3>${escapeHtml(art.title)}</h3>
                <p>${escapeHtml(truncateText(art.content, 160))}</p>
                <div class="content-meta">
                    <span><i class="fas fa-eye"></i> ${escapeHtml(art.views)} views</span>
                    <span><i class="fas fa-thumbs-up"></i> ${escapeHtml(art.likes)} likes</span>
                </div>
                <div class="content-actions">
                    <button type="button" class="btn-sm btn-secondary" data-action="read-article" data-id="${escapeHtml(art.id)}">View</button>
                    <button type="button" class="btn-sm btn-danger" data-action="delete-article" data-id="${escapeHtml(art.id)}">Delete</button>
                </div>
            </div>
        `
            )
            .join('');
    } catch (error) {
        listEl.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

async function openArticleModal(articleId) {
    try {
        const art = await window.utils.apiRequest(`/api/articles/${encodeURIComponent(articleId)}`);
        const { escapeHtml, formatTimeAgo } = window.utils;

        const container = document.createElement('div');
        container.className = 'article-modal-body';
        container.innerHTML = `
            <div class="content-meta">
                <span>By <strong>${escapeHtml(art.authorName)}</strong></span>
                <span>${escapeHtml(art.readTime)} min read</span>
                <span>${escapeHtml(art.views)} views</span>
            </div>
            <div class="article-full-text">${escapeHtml(art.content)}</div>
            <div class="content-actions">
                <button type="button" class="btn-sm ${art.liked ? 'btn-success' : 'btn-primary'}" id="modalLikeBtn">
                    <i class="fas fa-thumbs-up"></i> <span id="modalLikeCount">${escapeHtml(art.likes)}</span> ${art.liked ? 'Liked' : 'Like'}
                </button>
            </div>
            <hr>
            <h4>Comments (<span id="modalCommentCount">${(art.comments || []).length}</span>)</h4>
            <div id="modalCommentsList" class="comments-list">
                ${
                    (art.comments || []).length
                        ? art.comments
                              .map(
                                  (c) => `
                            <div class="comment-item">
                                <div class="comment-meta"><strong>${escapeHtml(c.authorName)}</strong> · ${escapeHtml(formatTimeAgo(c.createdAt))}</div>
                                <p>${escapeHtml(c.content)}</p>
                            </div>
                        `
                              )
                              .join('')
                        : '<p class="text-muted">No comments yet.</p>'
                }
            </div>
            <form id="modalCommentForm" class="modal-form">
                <textarea id="modalCommentInput" rows="2" placeholder="Add a comment..." required maxlength="2000"></textarea>
                <button type="submit" class="btn btn-sm btn-primary">Post Comment</button>
            </form>
        `;

        container.querySelector('#modalLikeBtn').addEventListener('click', async () => {
            const res = await toggleArticleLike(articleId);
            if (res) {
                container.querySelector('#modalLikeCount').textContent = String(res.likes);
                const btn = container.querySelector('#modalLikeBtn');
                btn.className = `btn-sm ${res.liked ? 'btn-success' : 'btn-primary'}`;
                btn.lastChild.textContent = res.liked ? ' Liked' : ' Like';
                if (window.realmState.activeTab === 'articles') loadArticles(window.realmState.articlesPage);
            }
        });

        container.querySelector('#modalCommentForm').addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const input = container.querySelector('#modalCommentInput');
            const content = input.value.trim();
            if (!content) return;
            try {
                const c = await window.utils.apiRequest(`/api/articles/${encodeURIComponent(articleId)}/comment`, {
                    method: 'POST',
                    body: JSON.stringify({ content }),
                });
                const list = container.querySelector('#modalCommentsList');
                if (list.querySelector('.text-muted')) list.innerHTML = '';
                const div = document.createElement('div');
                div.className = 'comment-item';
                div.innerHTML = `<div class="comment-meta"><strong>${escapeHtml(c.authorName)}</strong> · Just now</div><p>${escapeHtml(c.content)}</p>`;
                list.appendChild(div);
                const countEl = container.querySelector('#modalCommentCount');
                countEl.textContent = String(Number(countEl.textContent) + 1);
                input.value = '';
                window.components.showToast('Comment posted', 'success');
            } catch (err) {
                window.components.showToast(err.message, 'error');
            }
        });

        window.components.createModal(art.title, container, [
            { text: 'Close', class: 'btn-secondary', onClick: (mid) => window.components.closeModal(mid) },
        ]);
    } catch (error) {
        window.components.showToast(error.message || 'Failed to load article', 'error');
    }
}

async function toggleArticleLike(articleId, reloadFn) {
    try {
        const res = await window.utils.apiRequest(`/api/articles/${encodeURIComponent(articleId)}/like`, {
            method: 'POST',
        });
        if (reloadFn) reloadFn();
        return res;
    } catch (error) {
        window.components.showToast(error.message || 'Failed to update like', 'error');
        return null;
    }
}

async function deleteArticle(articleId, reloadFn) {
    try {
        await window.utils.apiRequest(`/api/articles/${encodeURIComponent(articleId)}`, { method: 'DELETE' });
        window.components.showToast('Article deleted', 'success');
        if (reloadFn) reloadFn();
    } catch (error) {
        window.components.showToast(error.message || 'Failed to delete article', 'error');
    }
}

// ── Q&A ──
async function handleAskQuestion(e) {
    e.preventDefault();
    const payload = {
        title: document.getElementById('questionTitle').value.trim(),
        content: document.getElementById('questionContent').value.trim(),
        tags: document.getElementById('questionTags').value,
    };
    try {
        await window.utils.apiRequest('/api/questions', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        document.getElementById('questionForm').reset();
        document.getElementById('askQuestionForm')?.classList.add('is-hidden');
        window.components.showToast('Question posted successfully!', 'success');
        loadQuestions(1);
    } catch (error) {
        window.components.showToast(error.message || 'Failed to post question', 'error');
    }
}

async function loadQuestions(page = 1) {
    const listEl = document.getElementById('questionsList');
    if (!listEl) return;
    window.realmState.questionsPage = page;
    listEl.innerHTML = '<div class="empty-state"><p>Loading questions...</p></div>';

    const params = new URLSearchParams({ page: String(page), limit: '10' });
    const search = document.getElementById('qaSearchInput')?.value.trim();
    const unanswered = document.getElementById('qaUnansweredOnly')?.checked;
    if (search) params.set('search', search);
    if (unanswered) params.set('unanswered', 'true');

    try {
        const res = await window.utils.apiRequest(`/api/questions?${params.toString()}`);
        displayQuestions(res.data || []);
        renderPagination('questionsPagination', res.page || 1, res.pages || 1, loadQuestions);
    } catch (error) {
        listEl.innerHTML = `<div class="error-state"><p>${window.utils.escapeHtml(error.message)}</p></div>`;
    }
}

function displayQuestions(questions) {
    const listEl = document.getElementById('questionsList');
    if (!listEl) return;
    const { escapeHtml } = window.utils;
    const user = window.realmState.currentUser;

    if (!questions.length) {
        listEl.innerHTML = '<div class="empty-state"><i class="fas fa-question-circle"></i><p>No questions found. Be the first to ask!</p></div>';
        return;
    }

    listEl.innerHTML = questions
        .map((q) => {
            const canDelete = user && (user.id === q.askedBy || user.userType === 'admin');
            return `
            <div class="content-card">
                <div class="card-top-row">
                    <h3>${escapeHtml(q.title)}</h3>
                    ${q.solved ? '<span class="status-badge status-verified">Solved</span>' : '<span class="status-badge status-pending">Open</span>'}
                </div>
                <p>${escapeHtml(q.content)}</p>
                <div class="content-meta">
                    <span><i class="fas fa-user"></i> ${escapeHtml(q.askedByName)}</span>
                    <span><i class="fas fa-calendar"></i> ${escapeHtml(new Date(q.createdAt).toLocaleDateString())}</span>
                    <span><i class="fas fa-comments"></i> ${(q.answers || []).length} answers</span>
                </div>
                ${
                    Array.isArray(q.tags) && q.tags.length
                        ? `<div class="content-tags">${q.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>`
                        : ''
                }
                <div class="content-actions">
                    <button type="button" class="btn-sm btn-primary" data-action="view-question" data-id="${escapeHtml(q.id)}">View &amp; Answer</button>
                    ${canDelete ? `<button type="button" class="btn-sm btn-danger" data-action="delete-question" data-id="${escapeHtml(q.id)}">Delete</button>` : ''}
                </div>
            </div>
        `;
        })
        .join('');
}

async function openQuestionModal(questionId) {
    try {
        const q = await window.utils.apiRequest(`/api/questions/${encodeURIComponent(questionId)}`);
        const { escapeHtml, formatTimeAgo, capitalizeFirst } = window.utils;
        const user = window.realmState.currentUser;
        const canAccept = user && (user.id === q.askedBy || user.userType === 'admin');

        const container = document.createElement('div');

        function renderBody(questionObj) {
            container.innerHTML = `
                <div class="content-meta">
                    <span>Asked by <strong>${escapeHtml(questionObj.askedByName)}</strong></span>
                    <span>${escapeHtml(formatTimeAgo(questionObj.createdAt))}</span>
                    ${questionObj.solved ? '<span class="status-badge status-verified">Solved</span>' : ''}
                </div>
                <p class="question-full-text">${escapeHtml(questionObj.content)}</p>
                <hr>
                <h4>Answers (${(questionObj.answers || []).length})</h4>
                <div class="answers-list">
                    ${
                        (questionObj.answers || []).length
                            ? questionObj.answers
                                  .map(
                                      (a) => `
                                <div class="answer-item ${a.accepted ? 'accepted-answer' : ''}">
                                    <div class="answer-meta">
                                        <strong>${escapeHtml(a.answeredByName)}</strong> (${escapeHtml(capitalizeFirst(a.answeredByType))}) · ${escapeHtml(formatTimeAgo(a.createdAt))}
                                        ${a.accepted ? '<span class="status-badge status-verified">Accepted</span>' : ''}
                                    </div>
                                    <p>${escapeHtml(a.content)}</p>
                                    ${
                                        canAccept && !a.accepted
                                            ? `<button type="button" class="btn-sm btn-success" data-accept-aid="${escapeHtml(a.id)}">Mark Accepted</button>`
                                            : ''
                                    }
                                </div>
                            `
                                  )
                                  .join('')
                            : '<p class="text-muted">No answers yet. Share your knowledge below!</p>'
                    }
                </div>
                <form id="modalAnswerForm" class="modal-form">
                    <textarea id="modalAnswerInput" rows="3" placeholder="Write your answer..." required minlength="2"></textarea>
                    <button type="submit" class="btn btn-primary btn-sm">Submit Answer</button>
                </form>
            `;

            container.querySelectorAll('[data-accept-aid]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    try {
                        await window.utils.apiRequest(
                            `/api/questions/${encodeURIComponent(questionId)}/answers/${encodeURIComponent(btn.dataset.acceptAid)}/accept`,
                            { method: 'PATCH' }
                        );
                        window.components.showToast('Answer accepted!', 'success');
                        const refreshed = await window.utils.apiRequest(`/api/questions/${encodeURIComponent(questionId)}`);
                        renderBody(refreshed);
                        if (window.realmState.activeTab === 'qa') loadQuestions(window.realmState.questionsPage);
                    } catch (err) {
                        window.components.showToast(err.message, 'error');
                    }
                });
            });

            container.querySelector('#modalAnswerForm').addEventListener('submit', async (ev) => {
                ev.preventDefault();
                const content = container.querySelector('#modalAnswerInput').value.trim();
                if (!content) return;
                try {
                    await window.utils.apiRequest(`/api/questions/${encodeURIComponent(questionId)}/answer`, {
                        method: 'POST',
                        body: JSON.stringify({ content }),
                    });
                    window.components.showToast('Answer posted!', 'success');
                    const refreshed = await window.utils.apiRequest(`/api/questions/${encodeURIComponent(questionId)}`);
                    renderBody(refreshed);
                    if (window.realmState.activeTab === 'qa') loadQuestions(window.realmState.questionsPage);
                } catch (err) {
                    window.components.showToast(err.message, 'error');
                }
            });
        }

        renderBody(q);
        window.components.createModal(q.title, container, [
            { text: 'Close', class: 'btn-secondary', onClick: (mid) => window.components.closeModal(mid) },
        ]);
    } catch (error) {
        window.components.showToast(error.message || 'Failed to load question', 'error');
    }
}

async function deleteQuestion(questionId, reloadFn) {
    try {
        await window.utils.apiRequest(`/api/questions/${encodeURIComponent(questionId)}`, { method: 'DELETE' });
        window.components.showToast('Question deleted', 'success');
        if (reloadFn) reloadFn();
    } catch (error) {
        window.components.showToast(error.message || 'Failed to delete question', 'error');
    }
}

// ── MENTORSHIP & ALUMNI NETWORK ──
async function loadMentorshipTab() {
    const alumniEl = document.getElementById('mentorshipAlumniList');
    const reqEl = document.getElementById('studentMentorshipRequests');
    if (!alumniEl || !reqEl) return;

    const search = document.getElementById('mentorSearchInput')?.value.trim() || '';
    const { escapeHtml } = window.utils;

    try {
        const [alumniRes, requests] = await Promise.all([
            window.utils.apiRequest(`/api/alumni${search ? `?search=${encodeURIComponent(search)}` : ''}`),
            window.utils.apiRequest('/api/mentorship'),
        ]);

        const alumni = alumniRes.data || [];
        alumniEl.innerHTML = alumni.length
            ? alumni
                  .map(
                      (a) => `
                <div class="content-card">
                    <h3>${escapeHtml(a.fullName)}</h3>
                    <p>${escapeHtml(a.course)} · ${escapeHtml(a.branch)} (Batch ${escapeHtml(a.year)})</p>
                    <p>${escapeHtml(a.bio || 'Verified Alumni Mentor')}</p>
                    ${
                        Array.isArray(a.skills) && a.skills.length
                            ? `<div class="content-tags">${a.skills.map((s) => `<span class="tag">${escapeHtml(s)}</span>`).join('')}</div>`
                            : ''
                    }
                    <div class="content-actions">
                        <button type="button" class="btn-sm btn-primary" data-action="request-mentorship" data-id="${escapeHtml(a.id)}" data-name="${escapeHtml(a.fullName)}">Request Mentorship</button>
                    </div>
                </div>
            `
                  )
                  .join('')
            : '<div class="empty-state"><p>No verified alumni mentors found.</p></div>';

        reqEl.innerHTML = requests.length
            ? requests
                  .map(
                      (r) => `
                <div class="content-card">
                    <div class="card-top-row">
                        <h3>${escapeHtml(r.topic)}</h3>
                        <span class="status-badge ${r.status === 'accepted' ? 'status-verified' : 'status-pending'}">${escapeHtml(r.status)}</span>
                    </div>
                    <p><strong>Mentor:</strong> ${escapeHtml(r.alumniName)}</p>
                    <p>${escapeHtml(r.message)}</p>
                    ${r.responseMessage ? `<p><strong>Mentor Reply:</strong> ${escapeHtml(r.responseMessage)}</p>` : ''}
                </div>
            `
                  )
                  .join('')
            : '<div class="empty-state"><p>You have not sent any mentorship requests yet.</p></div>';
    } catch (error) {
        alumniEl.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

async function loadAlumniNetwork() {
    const listEl = document.getElementById('alumniNetworkList');
    if (!listEl) return;
    const search = document.getElementById('networkSearchInput')?.value.trim() || '';
    const { escapeHtml, sanitizeUrl } = window.utils;

    try {
        const res = await window.utils.apiRequest(`/api/alumni${search ? `?search=${encodeURIComponent(search)}` : ''}`);
        const alumni = res.data || [];
        if (!alumni.length) {
            listEl.innerHTML = '<div class="empty-state"><p>No verified alumni found.</p></div>';
            return;
        }
        listEl.innerHTML = alumni
            .map((a) => {
                const li = sanitizeUrl(a.socialLinks?.linkedin);
                const gh = sanitizeUrl(a.socialLinks?.github);
                return `
                <div class="content-card">
                    <h3>${escapeHtml(a.fullName)}</h3>
                    <p>${escapeHtml(a.course)} · ${escapeHtml(a.branch)} (${escapeHtml(a.year)})</p>
                    <p>${escapeHtml(a.bio || 'REALM Alumni')}</p>
                    ${
                        Array.isArray(a.skills) && a.skills.length
                            ? `<div class="content-tags">${a.skills.map((s) => `<span class="tag">${escapeHtml(s)}</span>`).join('')}</div>`
                            : ''
                    }
                    <div class="content-actions">
                        <button type="button" class="btn-sm btn-primary" data-action="request-mentorship" data-id="${escapeHtml(a.id)}" data-name="${escapeHtml(a.fullName)}">Connect</button>
                        ${li ? `<a class="btn-sm btn-secondary" href="${escapeHtml(li)}" target="_blank" rel="noopener noreferrer">LinkedIn</a>` : ''}
                        ${gh ? `<a class="btn-sm btn-secondary" href="${escapeHtml(gh)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ''}
                    </div>
                </div>
            `;
            })
            .join('');
    } catch (error) {
        listEl.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

function openMentorshipRequestModal(alumniId, alumniName) {
    const { escapeHtml } = window.utils;
    const html = `
        <div class="modal-form">
            <p>Request mentorship from <strong>${escapeHtml(alumniName)}</strong></p>
            <div class="form-group"><label>Topic</label><input id="mntTopic" placeholder="e.g., Backend career advice" required minlength="3"></div>
            <div class="form-group"><label>Preferred Time</label><input id="mntTime" placeholder="e.g., Weekends after 5 PM"></div>
            <div class="form-group"><label>Message</label><textarea id="mntMessage" rows="3" placeholder="Briefly introduce yourself and your goals..." required minlength="5"></textarea></div>
        </div>
    `;
    window.components.createModal('Request Mentorship', html, [
        {
            text: 'Send Request',
            class: 'btn-primary',
            onClick: async (mid) => {
                try {
                    await window.utils.apiRequest('/api/mentorship', {
                        method: 'POST',
                        body: JSON.stringify({
                            alumniId,
                            topic: document.getElementById('mntTopic').value.trim(),
                            preferredTime: document.getElementById('mntTime').value.trim(),
                            message: document.getElementById('mntMessage').value.trim(),
                        }),
                    });
                    window.components.showToast('Mentorship request sent!', 'success');
                    window.components.closeModal(mid);
                    if (window.realmState.activeTab === 'mentorship') loadMentorshipTab();
                } catch (err) {
                    window.components.showToast(err.message, 'error');
                }
            },
        },
        { text: 'Cancel', class: 'btn-secondary', onClick: (mid) => window.components.closeModal(mid) },
    ]);
}

async function loadAlumniMentorship() {
    const listEl = document.getElementById('alumniMentorshipList');
    if (!listEl) return;
    const { escapeHtml } = window.utils;
    try {
        const requests = await window.utils.apiRequest('/api/mentorship');
        if (!requests.length) {
            listEl.innerHTML = '<div class="empty-state"><p>No mentorship requests received yet.</p></div>';
            return;
        }
        listEl.innerHTML = requests
            .map(
                (r) => `
            <div class="content-card">
                <div class="card-top-row">
                    <h3>${escapeHtml(r.topic)}</h3>
                    <span class="status-badge ${r.status === 'accepted' ? 'status-verified' : 'status-pending'}">${escapeHtml(r.status)}</span>
                </div>
                <p><strong>Student:</strong> ${escapeHtml(r.studentName)} ${r.preferredTime ? `· Preferred: ${escapeHtml(r.preferredTime)}` : ''}</p>
                <p>${escapeHtml(r.message)}</p>
                ${r.responseMessage ? `<p><strong>Response:</strong> ${escapeHtml(r.responseMessage)}</p>` : ''}
                <div class="content-actions">
                    ${
                        r.status === 'pending'
                            ? `<button type="button" class="btn-sm btn-success" data-action="respond-mentorship" data-id="${escapeHtml(r.id)}" data-status="accepted">Accept</button>
                               <button type="button" class="btn-sm btn-danger" data-action="respond-mentorship" data-id="${escapeHtml(r.id)}" data-status="rejected">Decline</button>`
                            : ''
                    }
                    ${
                        r.status === 'accepted'
                            ? `<button type="button" class="btn-sm btn-primary" data-action="respond-mentorship" data-id="${escapeHtml(r.id)}" data-status="completed">Mark Completed</button>`
                            : ''
                    }
                </div>
            </div>
        `
            )
            .join('');
    } catch (error) {
        listEl.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

function respondToMentorship(requestId, status) {
    const html = `
        <div class="modal-form">
            <div class="form-group">
                <label>Optional message to student</label>
                <textarea id="mntResponseMsg" rows="3" placeholder="Share scheduling link or notes..."></textarea>
            </div>
        </div>
    `;
    window.components.createModal(`Update Request (${window.utils.capitalizeFirst(status)})`, html, [
        {
            text: 'Confirm',
            class: 'btn-primary',
            onClick: async (mid) => {
                try {
                    await window.utils.apiRequest(`/api/mentorship/${encodeURIComponent(requestId)}`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                            status,
                            responseMessage: document.getElementById('mntResponseMsg').value.trim(),
                        }),
                    });
                    window.components.showToast(`Request ${status}`, 'success');
                    window.components.closeModal(mid);
                    loadAlumniMentorship();
                } catch (err) {
                    window.components.showToast(err.message, 'error');
                }
            },
        },
        { text: 'Cancel', class: 'btn-secondary', onClick: (mid) => window.components.closeModal(mid) },
    ]);
}

// ── OFFICE HOURS ──
async function handleCreateOfficeHours(e) {
    e.preventDefault();
    const payload = {
        date: document.getElementById('ohDate').value,
        startTime: document.getElementById('ohStartTime').value,
        endTime: document.getElementById('ohEndTime').value,
        maxBookings: Number.parseInt(document.getElementById('ohMaxBookings').value, 10) || 1,
        description: document.getElementById('ohDescription').value.trim(),
    };
    try {
        await window.utils.apiRequest('/api/office-hours', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        document.getElementById('officeHoursForm').reset();
        window.components.showToast('Office hours slot created!', 'success');
        loadAlumniOfficeHours();
    } catch (error) {
        window.components.showToast(error.message || 'Failed to create slot', 'error');
    }
}

async function loadStudentOfficeHours() {
    const listEl = document.getElementById('studentOfficeHoursList');
    if (!listEl) return;
    const { escapeHtml, formatTime } = window.utils;
    const uid = window.realmState.currentUser?.id;

    try {
        const slots = await window.utils.apiRequest('/api/office-hours');
        if (!slots.length) {
            listEl.innerHTML = '<div class="empty-state"><p>No office hour slots available right now.</p></div>';
            return;
        }
        listEl.innerHTML = slots
            .map((s) => {
                const bookings = Array.isArray(s.bookings) ? s.bookings : [];
                const bookedByMe = uid && bookings.some((b) => b.userId === uid);
                const isFull = bookings.length >= s.maxBookings || s.status === 'full';
                const summary = `${s.alumniName} on ${s.date} (${formatTime(s.startTime)} - ${formatTime(s.endTime)})`;
                return `
                <div class="content-card">
                    <div class="card-top-row">
                        <h3>${escapeHtml(s.alumniName)}</h3>
                        <span class="status-badge ${bookedByMe ? 'status-verified' : 'status-active'}">${bookedByMe ? 'Booked' : escapeHtml(s.status)}</span>
                    </div>
                    <p>${escapeHtml(s.description)}</p>
                    <div class="content-meta">
                        <span><i class="fas fa-calendar"></i> ${escapeHtml(s.date)}</span>
                        <span><i class="fas fa-clock"></i> ${escapeHtml(formatTime(s.startTime))} - ${escapeHtml(formatTime(s.endTime))}</span>
                        <span><i class="fas fa-users"></i> ${bookings.length}/${escapeHtml(s.maxBookings)} booked</span>
                    </div>
                    <div class="content-actions">
                        ${
                            bookedByMe
                                ? '<button type="button" class="btn-sm btn-success" disabled>Booked</button>'
                                : `<button type="button" class="btn-sm btn-primary" data-action="book-slot" data-id="${escapeHtml(s.id)}" data-summary="${escapeHtml(summary)}" ${isFull ? 'disabled' : ''}>${isFull ? 'Full' : 'Book Slot'}</button>`
                        }
                    </div>
                </div>
            `;
            })
            .join('');
    } catch (error) {
        listEl.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

function openBookSlotModal(slotId, summary) {
    const { escapeHtml } = window.utils;
    const html = `
        <div class="modal-form">
            <p>Booking: <strong>${escapeHtml(summary)}</strong></p>
            <div class="form-group">
                <label>Topic / Questions (optional)</label>
                <textarea id="ohBookingMsg" rows="3" placeholder="What would you like to discuss?"></textarea>
            </div>
        </div>
    `;
    window.components.createModal('Book Office Hours', html, [
        {
            text: 'Confirm Booking',
            class: 'btn-primary',
            onClick: async (mid) => {
                try {
                    await window.utils.apiRequest(`/api/office-hours/${encodeURIComponent(slotId)}/book`, {
                        method: 'POST',
                        body: JSON.stringify({
                            message: document.getElementById('ohBookingMsg').value.trim(),
                        }),
                    });
                    window.components.showToast('Office hours booked!', 'success');
                    window.components.closeModal(mid);
                    loadStudentOfficeHours();
                } catch (err) {
                    window.components.showToast(err.message, 'error');
                }
            },
        },
        { text: 'Cancel', class: 'btn-secondary', onClick: (mid) => window.components.closeModal(mid) },
    ]);
}

async function loadAlumniOfficeHours() {
    const listEl = document.getElementById('alumniOfficeHoursList');
    if (!listEl || !window.realmState.currentUser) return;
    const { escapeHtml, formatTime } = window.utils;

    try {
        const slots = await window.utils.apiRequest(
            `/api/office-hours?alumniId=${encodeURIComponent(window.realmState.currentUser.id)}`
        );
        if (!slots.length) {
            listEl.innerHTML = '<div class="empty-state"><p>You have no scheduled office hour slots.</p></div>';
            return;
        }
        listEl.innerHTML = slots
            .map((s) => {
                const bookings = Array.isArray(s.bookings) ? s.bookings : [];
                return `
                <div class="content-card">
                    <div class="card-top-row">
                        <h3>${escapeHtml(s.date)} · ${escapeHtml(formatTime(s.startTime))} - ${escapeHtml(formatTime(s.endTime))}</h3>
                        <span class="status-badge status-active">${bookings.length}/${escapeHtml(s.maxBookings)} booked</span>
                    </div>
                    <p>${escapeHtml(s.description)}</p>
                    ${
                        bookings.length
                            ? `<ul class="simple-list">${bookings
                                  .map((b) => `<li><strong>${escapeHtml(b.userName)}</strong>${b.message ? `: ${escapeHtml(b.message)}` : ''}</li>`)
                                  .join('')}</ul>`
                            : '<p class="text-muted">No bookings yet.</p>'
                    }
                    <div class="content-actions">
                        <button type="button" class="btn-sm btn-danger" data-action="delete-slot" data-id="${escapeHtml(s.id)}">Delete Slot</button>
                    </div>
                </div>
            `;
            })
            .join('');
    } catch (error) {
        listEl.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

async function deleteOfficeHourSlot(slotId) {
    try {
        await window.utils.apiRequest(`/api/office-hours/${encodeURIComponent(slotId)}`, { method: 'DELETE' });
        window.components.showToast('Slot deleted', 'success');
        loadAlumniOfficeHours();
    } catch (error) {
        window.components.showToast(error.message, 'error');
    }
}

// ── ADMIN PANEL ──
async function loadAdminOverview() {
    const container = document.getElementById('adminOverviewStats');
    if (!container) return;
    const { escapeHtml } = window.utils;
    try {
        const stats = await window.utils.apiRequest('/api/admin/stats');
        const cards = [
            ['Total Users', stats.users.total],
            ['Students', stats.users.students],
            ['Alumni', stats.users.alumni],
            ['Pending Verifications', stats.users.pending],
            ['Active Events', stats.content.activeEvents],
            ['Published Articles', stats.content.articles],
            ['Questions', stats.content.questions],
            ['Pending Mentorships', stats.content.pendingMentorship],
        ];
        container.innerHTML = cards
            .map(
                ([label, val]) => `
            <div class="stat-card">
                <span class="stat-number">${escapeHtml(val)}</span>
                <div class="stat-label">${escapeHtml(label)}</div>
            </div>
        `
            )
            .join('');
    } catch (error) {
        container.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

async function handleAdminBroadcast(e) {
    e.preventDefault();
    const payload = {
        title: document.getElementById('notifyTitle').value.trim(),
        message: document.getElementById('notifyMessage').value.trim(),
        targetType: document.getElementById('notifyTarget').value || undefined,
    };
    try {
        const res = await window.utils.apiRequest('/api/admin/notify', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        document.getElementById('adminNotifyForm').reset();
        window.components.showToast(res.message || 'Notifications sent', 'success');
    } catch (error) {
        window.components.showToast(error.message, 'error');
    }
}

async function loadAdminUsers(page = 1) {
    const container = document.getElementById('adminUsersList');
    if (!container) return;
    window.realmState.adminUsersPage = page;

    const params = new URLSearchParams({ page: String(page), limit: '15' });
    const search = document.getElementById('adminUserSearch')?.value.trim();
    const userType = document.getElementById('adminUserTypeFilter')?.value;
    const verified = document.getElementById('adminUserVerifiedFilter')?.value;
    if (search) params.set('search', search);
    if (userType) params.set('userType', userType);
    if (verified !== undefined && verified !== '') params.set('verified', verified);

    try {
        const res = await window.utils.apiRequest(`/api/admin/users?${params.toString()}`);
        displayAdminUsers(res.data || []);
        renderPagination('adminUsersPagination', res.page || 1, res.pages || 1, loadAdminUsers);
    } catch (error) {
        container.innerHTML = `<div class="error-state"><p>${window.utils.escapeHtml(error.message)}</p></div>`;
    }
}

function displayAdminUsers(users) {
    const container = document.getElementById('adminUsersList');
    if (!container) return;
    const { escapeHtml } = window.utils;

    if (!users.length) {
        container.innerHTML = '<div class="empty-state"><p>No users found.</p></div>';
        return;
    }

    container.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Course</th>
                    <th>Year</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                ${users
                    .map(
                        (u) => `
                    <tr>
                        <td>${escapeHtml(u.fullName)}</td>
                        <td>${escapeHtml(u.email)}</td>
                        <td>${escapeHtml(u.userType)}</td>
                        <td>${escapeHtml(u.course)}</td>
                        <td>${escapeHtml(u.year)}</td>
                        <td><span class="status-badge ${u.verified ? 'status-verified' : 'status-pending'}">${u.verified ? 'Verified' : 'Pending'}</span></td>
                        <td class="table-actions">
                            ${!u.verified ? `<button type="button" class="btn-sm btn-success" data-action="verify-user" data-id="${escapeHtml(u.id)}">Verify</button>` : ''}
                            ${u.userType !== 'admin' ? `<button type="button" class="btn-sm btn-danger" data-action="delete-user" data-id="${escapeHtml(u.id)}" data-name="${escapeHtml(u.fullName)}">Delete</button>` : ''}
                        </td>
                    </tr>
                `
                    )
                    .join('')}
            </tbody>
        </table>
    `;
}

async function verifyUser(userId) {
    try {
        await window.utils.apiRequest(`/api/admin/verify-user/${encodeURIComponent(userId)}`, {
            method: 'POST',
        });
        window.components.showToast('User verified successfully!', 'success');
        loadAdminUsers(window.realmState.adminUsersPage);
        refreshDashboardStats();
    } catch (error) {
        window.components.showToast(error.message || 'Failed to verify user', 'error');
    }
}

function confirmDeleteUser(userId, name) {
    const { escapeHtml } = window.utils;
    window.components.createModal(
        'Confirm User Deletion',
        `<p>Are you sure you want to delete user <strong>${escapeHtml(name)}</strong>? This action cannot be undone.</p>`,
        [
            {
                text: 'Delete User',
                class: 'btn-danger',
                onClick: async (mid) => {
                    try {
                        await window.utils.apiRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
                            method: 'DELETE',
                        });
                        window.components.showToast('User deleted', 'success');
                        window.components.closeModal(mid);
                        loadAdminUsers(window.realmState.adminUsersPage);
                    } catch (err) {
                        window.components.showToast(err.message, 'error');
                    }
                },
            },
            { text: 'Cancel', class: 'btn-secondary', onClick: (mid) => window.components.closeModal(mid) },
        ]
    );
}

async function loadAdminEvents() {
    const container = document.getElementById('adminEventsList');
    if (!container) return;
    const { escapeHtml } = window.utils;
    try {
        const res = await window.utils.apiRequest('/api/events?includeAllStatuses=true&limit=50');
        const events = res.data || [];
        if (!events.length) {
            container.innerHTML = '<div class="empty-state"><p>No events found.</p></div>';
            return;
        }
        container.innerHTML = events
            .map(
                (ev) => `
            <div class="content-card">
                <div class="card-top-row">
                    <h3>${escapeHtml(ev.title)}</h3>
                    <span class="status-badge status-active">${escapeHtml(ev.status)}</span>
                </div>
                <div class="content-meta">
                    <span>By ${escapeHtml(ev.createdByName)}</span>
                    <span>${escapeHtml(ev.date)}</span>
                    <span>${(ev.participants || []).length}/${escapeHtml(ev.maxParticipants)}</span>
                </div>
                <div class="content-actions">
                    <button type="button" class="btn-sm btn-secondary" data-action="view-event" data-id="${escapeHtml(ev.id)}">View</button>
                    <button type="button" class="btn-sm btn-danger" data-action="delete-event" data-id="${escapeHtml(ev.id)}">Delete</button>
                </div>
            </div>
        `
            )
            .join('');
    } catch (error) {
        container.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

async function loadAdminContent() {
    const artEl = document.getElementById('adminArticlesList');
    const qEl = document.getElementById('adminQuestionsList');
    if (!artEl || !qEl) return;
    const { escapeHtml } = window.utils;
    try {
        const [artRes, qRes] = await Promise.all([
            window.utils.apiRequest('/api/articles?includeUnpublished=true&limit=50'),
            window.utils.apiRequest('/api/questions?limit=50'),
        ]);
        const articles = artRes.data || [];
        const questions = qRes.data || [];

        artEl.innerHTML = articles.length
            ? articles
                  .map(
                      (a) => `
                <div class="content-card">
                    <h4>${escapeHtml(a.title)}</h4>
                    <div class="content-meta"><span>By ${escapeHtml(a.authorName)}</span><span>${escapeHtml(a.views)} views</span></div>
                    <div class="content-actions">
                        <button type="button" class="btn-sm btn-secondary" data-action="read-article" data-id="${escapeHtml(a.id)}">View</button>
                        <button type="button" class="btn-sm btn-danger" data-action="delete-article" data-id="${escapeHtml(a.id)}">Delete</button>
                    </div>
                </div>
            `
                  )
                  .join('')
            : '<div class="empty-state"><p>No articles.</p></div>';

        qEl.innerHTML = questions.length
            ? questions
                  .map(
                      (q) => `
                <div class="content-card">
                    <h4>${escapeHtml(q.title)}</h4>
                    <div class="content-meta"><span>By ${escapeHtml(q.askedByName)}</span><span>${(q.answers || []).length} answers</span></div>
                    <div class="content-actions">
                        <button type="button" class="btn-sm btn-secondary" data-action="view-question" data-id="${escapeHtml(q.id)}">View</button>
                        <button type="button" class="btn-sm btn-danger" data-action="delete-question" data-id="${escapeHtml(q.id)}">Delete</button>
                    </div>
                </div>
            `
                  )
                  .join('')
            : '<div class="empty-state"><p>No questions.</p></div>';
    } catch (error) {
        artEl.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

async function loadAdminAnalytics() {
    const container = document.getElementById('adminAnalyticsContainer');
    if (!container) return;
    const { escapeHtml } = window.utils;
    try {
        const stats = await window.utils.apiRequest('/api/admin/stats');
        const metrics = [
            ['Verified Non-Admin Users', stats.users.verified],
            ['New Users (7 Days)', stats.users.newLast7],
            ['New Users (30 Days)', stats.users.newLast30],
            ['Total Events', stats.content.events],
            ['Answered Questions', stats.content.answeredQuestions],
            ['Total Mentorship Requests', stats.content.mentorshipRequests],
        ];
        container.innerHTML = metrics
            .map(
                ([label, val]) => `
            <div class="stat-card">
                <span class="stat-number">${escapeHtml(val)}</span>
                <div class="stat-label">${escapeHtml(label)}</div>
            </div>
        `
            )
            .join('');
    } catch (error) {
        container.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

async function loadAdminHealth() {
    const container = document.getElementById('adminHealthContainer');
    if (!container) return;
    const { escapeHtml } = window.utils;
    try {
        const health = await window.utils.apiRequest('/api/health');
        container.innerHTML = `
            <p><strong>Service Status:</strong> <span class="status-badge status-verified">${escapeHtml(health.status)}</span></p>
            <p><strong>Database:</strong> ${escapeHtml(health.database)}</p>
            <p><strong>Environment:</strong> ${escapeHtml(health.env)}</p>
            <p><strong>Uptime:</strong> ${escapeHtml(health.uptime)}s</p>
            <p><strong>Timestamp:</strong> ${escapeHtml(health.ts)}</p>
        `;
    } catch (error) {
        container.innerHTML = `<div class="error-state"><p>${escapeHtml(error.message)}</p></div>`;
    }
}

window.realmApp = {
    switchTab,
    refreshDashboardStats,
    renderUserProfile,
};
