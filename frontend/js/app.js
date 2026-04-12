// js/app.js


let currentUser = null;
let authToken = null;
const API_BASE_URL = window.REALM_API_BASE_URL
    || localStorage.getItem('realmApiBaseUrl')
    || (window.location.port === '3000' ? '' : 'http://localhost:3000');

const authPage = document.getElementById('auth-page');
const dashboardPage = document.getElementById('dashboard-page');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');

document.addEventListener('DOMContentLoaded', function() {
    hideLoadingScreen();
    updateServerStatus();

    const token = localStorage.getItem('authToken');
    if (token) {
        authToken = token;
        loadUserProfile();
    }

    setupEventListeners();
});

function hideLoadingScreen() {
    setTimeout(() => {
        const loadingScreen = document.getElementById('loading-screen');
        if (loadingScreen) {
            loadingScreen.classList.add('fade-out');
            setTimeout(() => {
                loadingScreen.style.display = 'none';
            }, 500);
        }
    }, 1000);
}

async function updateServerStatus() {
    const apiStatus = document.getElementById('apiStatus');
    if (!apiStatus) return;

    try {
        const response = await fetch(`${API_BASE_URL}/api/health`);
        if (response.ok) {
            apiStatus.className = 'api-status online';
            apiStatus.querySelector('.status-text').textContent = 'Server online';
            return;
        }
    } catch (error) {
        console.warn('Health check failed:', error);
    }

    apiStatus.className = 'api-status offline';
    apiStatus.querySelector('.status-text').textContent = 'Server unreachable';
}

function setupEventListeners() {
    // Auth toggles
    document.getElementById('showRegister')?.addEventListener('click', (e) => {
        e.preventDefault();
        showRegisterForm();
    });

    document.getElementById('showLogin')?.addEventListener('click', (e) => {
        e.preventDefault();
        showLoginForm();
    });

    // Form submissions
    document.getElementById('loginForm')?.addEventListener('submit', handleLogin);
    document.getElementById('registerForm')?.addEventListener('submit', handleRegister);
    document.getElementById('logoutBtn')?.addEventListener('click', handleLogout);

    // Tab navigation
    document.querySelectorAll('[data-tab]').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            switchTab(e.target.dataset.tab);
        });
    });

    document.getElementById('globalSearch')?.addEventListener('input', debounce((e) => {
        handleGlobalSearch(e.target.value);
    }, 200));

    // Content form submissions
    document.getElementById('hostEventForm')?.addEventListener('submit', handleCreateEvent);
    document.getElementById('writeArticleForm')?.addEventListener('submit', handleWriteArticle);
    document.getElementById('questionForm')?.addEventListener('submit', handleAskQuestion);
    document.getElementById('officeHoursForm')?.addEventListener('submit', handleCreateOfficeHours);

    // Q&A form toggle
    document.getElementById('askQuestionBtn')?.addEventListener('click', () => {
        document.getElementById('askQuestionForm').style.display = 'block';
    });

    document.getElementById('cancelQuestion')?.addEventListener('click', () => {
        document.getElementById('askQuestionForm').style.display = 'none';
        document.getElementById('questionForm').reset();
    });
}

function showRegisterForm() {
    loginForm.classList.remove('active');
    registerForm.classList.add('active');
}

function showLoginForm() {
    registerForm.classList.remove('active');
    loginForm.classList.add('active');
}

async function handleLogin(e) {
    e.preventDefault();
    
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;

    try {
        const { response, data } = await apiRequest('/api/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email, password }),
        });

        if (response.ok) {
            authToken = data.token;
            currentUser = data.user;
            
            localStorage.setItem('authToken', authToken);
            
            showDashboard();
            showAlert('Login successful!', 'success');
        } else {
            showAlert(data?.error || 'Login failed', 'error');
        }
    } catch (error) {
        console.error('Login error:', error);
        showAlert('Network error. Please try again.', 'error');
    }
}

async function handleRegister(e) {
    e.preventDefault();
    
    const formData = {
        fullName: document.getElementById('regFullName').value,
        email: document.getElementById('regEmail').value,
        password: document.getElementById('regPassword').value,
        userType: document.getElementById('regUserType').value,
        course: document.getElementById('regCourse').value,
        branch: document.getElementById('regBranch').value,
        year: parseInt(document.getElementById('regYear').value),
        enrollmentNumber: document.getElementById('regEnrollment').value
    };

    try {
        const { response, data } = await apiRequest('/api/register', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(formData),
        });

        if (response.ok) {
            showAlert('Account created successfully! Please login.', 'success');
            showLoginForm();
            document.getElementById('registerForm').reset();
        } else {
            const details = Array.isArray(data?.details) ? `: ${data.details[0]}` : '';
            showAlert((data?.error || 'Registration failed') + details, 'error');
        }
    } catch (error) {
        console.error('Registration error:', error);
        showAlert('Network error. Backend may be running on a different port. Try setting window.REALM_API_BASE_URL.', 'error');
    }
}

async function loadUserProfile() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/profile`, {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (response.ok) {
            currentUser = await response.json();
            showDashboard();
        } else {
            handleLogout();
        }
    } catch (error) {
        console.error('Profile load error:', error);
        handleLogout();
    }
}

function showDashboard() {
    authPage.classList.remove('active');
    dashboardPage.classList.add('active');
    
    document.getElementById('userName').textContent = currentUser.fullName;
    
    // Show appropriate navigation
    if (currentUser.userType === 'student') {
        document.getElementById('student-links').style.display = 'block';
        document.getElementById('alumni-links').style.display = 'none';
        document.getElementById('admin-links').style.display = 'none';
    } else if (currentUser.userType === 'alumni') {
        document.getElementById('alumni-links').style.display = 'block';
        document.getElementById('student-links').style.display = 'none';
        document.getElementById('admin-links').style.display = 'none';
    } else if (currentUser.userType === 'admin') {
        document.getElementById('admin-links').style.display = 'block';
        document.getElementById('student-links').style.display = 'none';
        document.getElementById('alumni-links').style.display = 'none';
    }
    
    loadDashboardStats();
    loadProfile();
}

async function loadDashboardStats() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/dashboard/stats`, {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (response.ok) {
            const stats = await response.json();
            displayStats(stats);
        }
    } catch (error) {
        console.error('Stats load error:', error);
    }
}

async function apiRequest(path, options = {}) {
    const response = await fetch(`${API_BASE_URL}${path}`, options);
    const contentType = response.headers.get('content-type') || '';

    let data = null;
    if (contentType.includes('application/json')) {
        data = await response.json();
    }

    return { response, data };
}

function displayStats(stats) {
    const statsGrid = document.getElementById('statsGrid');
    statsGrid.innerHTML = '';

    Object.entries(stats).forEach(([key, value]) => {
        const statCard = document.createElement('div');
        statCard.className = 'stat-card';
        
        const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
        
        statCard.innerHTML = `
            <span class="stat-number">${value}</span>
            <div class="stat-label">${label}</div>
        `;
        
        statsGrid.appendChild(statCard);
    });
}

function switchTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });
    
    document.querySelectorAll('[data-tab]').forEach(link => {
        link.classList.remove('active');
    });
    
    document.getElementById(`${tabName}-tab`).classList.add('active');
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
    
    // Load content based on tab
    switch(tabName) {
        case 'events':
            loadEvents();
            break;
        case 'articles':
            loadArticles();
            break;
        case 'qa':
            loadQuestions();
            break;
        case 'admin-users':
            loadAdminUsers();
            break;
    }
}

// Event Management
async function handleCreateEvent(e) {
    e.preventDefault();
    
    const eventData = {
        title: document.getElementById('eventTitle').value,
        description: document.getElementById('eventDescription').value,
        date: document.getElementById('eventDate').value,
        time: document.getElementById('eventTime').value,
        type: document.getElementById('eventType').value,
        maxParticipants: parseInt(document.getElementById('maxParticipants').value)
    };

    try {
        const response = await fetch('/api/events', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify(eventData),
        });

        if (response.ok) {
            showAlert('Event created successfully!', 'success');
            document.getElementById('hostEventForm').reset();
            if (document.getElementById('events-tab').classList.contains('active')) {
                loadEvents();
            }
        } else {
            const data = await response.json();
            showAlert(data.error || 'Failed to create event', 'error');
        }
    } catch (error) {
        console.error('Event creation error:', error);
        showAlert('Network error. Please try again.', 'error');
    }
}

async function loadEvents() {
    try {
        const response = await fetch('/api/events');
        if (response.ok) {
            const events = await response.json();
            displayEvents(events);
        }
    } catch (error) {
        console.error('Events load error:', error);
    }
}

function displayEvents(events) {
    const eventsList = document.getElementById('eventsList');
    if (!eventsList) return;

    if (events.length === 0) {
        eventsList.innerHTML = `<div class="empty-state">No events found yet. Check back soon for upcoming sessions.</div>`;
        return;
    }

    eventsList.innerHTML = events.map(event => `
        <div class="content-card">
            <h3>${event.title}</h3>
            <p>${event.description}</p>
            <div class="content-meta">
                <span>📅 ${event.date} at ${event.time}</span>
                <span>👥 ${event.participants.length}/${event.maxParticipants}</span>
            </div>
            <div class="content-tags">
                <span class="tag">${event.type}</span>
            </div>
            <div class="content-actions">
                ${event.participants.includes(currentUser.id) ? 
                    '<button class="btn-sm btn-success">Registered</button>' :
                    `<button class="btn-sm btn-primary" onclick="registerForEvent('${event.id}')">Register</button>`
                }
            </div>
        </div>
    `).join('');
}

async function registerForEvent(eventId) {
    try {
        const response = await fetch(`/api/events/${eventId}/register`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (response.ok) {
            showAlert('Successfully registered for event!', 'success');
            loadEvents();
        } else {
            const data = await response.json();
            showAlert(data.error || 'Failed to register', 'error');
        }
    } catch (error) {
        console.error('Event registration error:', error);
        showAlert('Network error. Please try again.', 'error');
    }
}

// Article Management
async function handleWriteArticle(e) {
    e.preventDefault();
    
    const articleData = {
        title: document.getElementById('articleTitle').value,
        content: document.getElementById('articleContent').value,
        tags: document.getElementById('articleTags').value.split(',').map(tag => tag.trim()).filter(tag => tag)
    };

    try {
        const response = await fetch('/api/articles', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify(articleData),
        });

        if (response.ok) {
            showAlert('Article published successfully!', 'success');
            document.getElementById('writeArticleForm').reset();
        } else {
            const data = await response.json();
            showAlert(data.error || 'Failed to publish article', 'error');
        }
    } catch (error) {
        console.error('Article creation error:', error);
        showAlert('Network error. Please try again.', 'error');
    }
}

async function loadArticles() {
    try {
        const response = await fetch('/api/articles');
        if (response.ok) {
            const articles = await response.json();
            displayArticles(articles);
        }
    } catch (error) {
        console.error('Articles load error:', error);
    }
}

function displayArticles(articles) {
    const articlesList = document.getElementById('articlesList');
    if (!articlesList) return;

    if (articles.length === 0) {
        articlesList.innerHTML = `<div class="empty-state">No articles published yet.</div>`;
        return;
    }

    articlesList.innerHTML = articles.map(article => `
        <div class="content-card">
            <h3>${article.title}</h3>
            <p>${article.content.substring(0, 200)}${article.content.length > 200 ? '...' : ''}</p>
            <div class="content-meta">
                <span>👤 ${article.authorName}</span>
                <span>📅 ${new Date(article.createdAt).toLocaleDateString()}</span>
            </div>
            ${article.tags.length > 0 ? `
                <div class="content-tags">
                    ${article.tags.map(tag => `<span class="tag">${tag}</span>`).join('')}
                </div>
            ` : ''}
            <div class="content-actions">
                <button class="btn-sm">👍 ${article.likes}</button>
                <button class="btn-sm">👁️ ${article.views}</button>
            </div>
        </div>
    `).join('');
}

// Q&A Management
async function handleAskQuestion(e) {
    e.preventDefault();
    
    const questionData = {
        title: document.getElementById('questionTitle').value,
        content: document.getElementById('questionContent').value,
        tags: document.getElementById('questionTags').value.split(',').map(tag => tag.trim()).filter(tag => tag)
    };

    try {
        const response = await fetch('/api/questions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify(questionData),
        });

        if (response.ok) {
            showAlert('Question posted successfully!', 'success');
            document.getElementById('questionForm').reset();
            document.getElementById('askQuestionForm').style.display = 'none';
            loadQuestions();
        } else {
            const data = await response.json();
            showAlert(data.error || 'Failed to post question', 'error');
        }
    } catch (error) {
        console.error('Question creation error:', error);
        showAlert('Network error. Please try again.', 'error');
    }
}

async function loadQuestions() {
    try {
        const response = await fetch('/api/questions');
        if (response.ok) {
            const questions = await response.json();
            displayQuestions(questions);
        }
    } catch (error) {
        console.error('Questions load error:', error);
    }
}

function displayQuestions(questions) {
    const questionsList = document.getElementById('questionsList');
    if (!questionsList) return;

    if (questions.length === 0) {
        questionsList.innerHTML = `<div class="empty-state">No questions found. Be the first to ask!</div>`;
        return;
    }

    questionsList.innerHTML = questions.map(question => `
        <div class="content-card">
            <h3>${question.title}</h3>
            <p>${question.content}</p>
            <div class="content-meta">
                <span>👤 ${question.askedByName}</span>
                <span>📅 ${new Date(question.createdAt).toLocaleDateString()}</span>
                <span>💬 ${question.answers.length} answers</span>
            </div>
            ${question.tags.length > 0 ? `
                <div class="content-tags">
                    ${question.tags.map(tag => `<span class="tag">${tag}</span>`).join('')}
                </div>
            ` : ''}
            <div class="content-actions">
                <button class="btn-sm btn-primary" onclick="answerQuestion('${question.id}')">Answer</button>
            </div>
        </div>
    `).join('');
}

// Office Hours
async function handleCreateOfficeHours(e) {
    e.preventDefault();
    
    const officeHoursData = {
        date: document.getElementById('ohDate').value,
        startTime: document.getElementById('ohStartTime').value,
        endTime: document.getElementById('ohEndTime').value,
        description: document.getElementById('ohDescription').value
    };

    try {
        const response = await fetch('/api/office-hours', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify(officeHoursData),
        });

        if (response.ok) {
            showAlert('Office hours slot created successfully!', 'success');
            document.getElementById('officeHoursForm').reset();
        } else {
            const data = await response.json();
            showAlert(data.error || 'Failed to create office hours', 'error');
        }
    } catch (error) {
        console.error('Office hours creation error:', error);
        showAlert('Network error. Please try again.', 'error');
    }
}

// Profile Management
function loadProfile() {
    const profileContainer = document.getElementById('profileContainer');
    if (!profileContainer) return;

    profileContainer.innerHTML = `
        <div class="profile-field">
            <label>Full Name</label>
            <div class="value">${currentUser.fullName}</div>
        </div>
        <div class="profile-field">
            <label>Email</label>
            <div class="value">${currentUser.email}</div>
        </div>
        <div class="profile-field">
            <label>User Type</label>
            <div class="value">${currentUser.userType.charAt(0).toUpperCase() + currentUser.userType.slice(1)}</div>
        </div>
        <div class="profile-field">
            <label>Course</label>
            <div class="value">${currentUser.course}</div>
        </div>
        <div class="profile-field">
            <label>Branch</label>
            <div class="value">${currentUser.branch}</div>
        </div>
        <div class="profile-field">
            <label>Year</label>
            <div class="value">${currentUser.year}</div>
        </div>
        <div class="profile-field">
            <label>Enrollment Number</label>
            <div class="value">${currentUser.enrollmentNumber}</div>
        </div>
        <div class="profile-field">
            <label>Verification Status</label>
            <div class="verification-status">
                <div class="verification-icon ${currentUser.verified ? 'verified' : 'unverified'}"></div>
                <span>${currentUser.verified ? 'Verified' : 'Pending Verification'}</span>
            </div>
        </div>
        <div class="profile-field">
            <label>Member Since</label>
            <div class="value">${new Date(currentUser.createdAt).toLocaleDateString()}</div>
        </div>
    `;
}

// Admin Functions
async function loadAdminUsers() {
    try {
        const response = await fetch('/api/admin/users', {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (response.ok) {
            const users = await response.json();
            displayAdminUsers(users);
        }
    } catch (error) {
        console.error('Admin users load error:', error);
    }
}

function displayAdminUsers(users) {
    const adminUsersList = document.getElementById('adminUsersList');
    if (!adminUsersList) return;

    if (users.length === 0) {
        adminUsersList.innerHTML = '<p>No users found.</p>';
        return;
    }

    adminUsersList.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Type</th>
                    <th>Course</th>
                    <th>Year</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                ${users.map(user => `
                    <tr>
                        <td>${user.fullName}</td>
                        <td>${user.email}</td>
                        <td>${user.userType}</td>
                        <td>${user.course}</td>
                        <td>${user.year}</td>
                        <td>
                            <span class="status-badge ${user.verified ? 'status-verified' : 'status-pending'}">
                                ${user.verified ? 'Verified' : 'Pending'}
                            </span>
                        </td>
                        <td>
                            ${!user.verified ? 
                                `<button class="btn-sm btn-success" onclick="verifyUser('${user.id}')">Verify</button>` :
                                '<span class="text-muted">Verified</span>'
                            }
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

function debounce(fn, delay = 200) {
    let timer;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), delay);
    };
}

function handleGlobalSearch(query) {
    const searchDropdown = document.getElementById('searchDropdown');
    if (!searchDropdown) return;

    const cleanedQuery = query.trim().toLowerCase();
    if (!cleanedQuery) {
        searchDropdown.innerHTML = '';
        searchDropdown.style.display = 'none';
        return;
    }

    const searchable = [
        { label: 'Dashboard', tab: 'dashboard', icon: 'fas fa-home' },
        { label: 'Events', tab: 'events', icon: 'fas fa-calendar' },
        { label: 'Articles', tab: 'articles', icon: 'fas fa-newspaper' },
        { label: 'Q&A', tab: 'qa', icon: 'fas fa-question-circle' },
        { label: 'Profile', tab: 'profile', icon: 'fas fa-user' }
    ];

    const matches = searchable.filter(item => item.label.toLowerCase().includes(cleanedQuery));
    if (matches.length === 0) {
        searchDropdown.innerHTML = '<div class="search-item">No results found</div>';
        searchDropdown.style.display = 'block';
        return;
    }

    searchDropdown.innerHTML = matches
        .map(item => `<button type="button" class="search-item" data-target-tab="${item.tab}">
            <i class="${item.icon}"></i> ${item.label}
        </button>`)
        .join('');
    searchDropdown.style.display = 'block';

    searchDropdown.querySelectorAll('.search-item[data-target-tab]').forEach((button) => {
        button.addEventListener('click', () => {
            switchTab(button.dataset.targetTab);
            searchDropdown.innerHTML = '';
            searchDropdown.style.display = 'none';
            document.getElementById('globalSearch').value = '';
        });
    });
}

async function verifyUser(userId) {
    try {
        const response = await fetch(`/api/admin/verify-user/${userId}`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (response.ok) {
            showAlert('User verified successfully!', 'success');
            loadAdminUsers();
        } else {
            const data = await response.json();
            showAlert(data.error || 'Failed to verify user', 'error');
        }
    } catch (error) {
        console.error('User verification error:', error);
        showAlert('Network error. Please try again.', 'error');
    }
}

function handleLogout() {
    authToken = null;
    currentUser = null;
    localStorage.removeItem('authToken');
    
    dashboardPage.classList.remove('active');
    authPage.classList.add('active');
    
    showLoginForm();
    showAlert('Logged out successfully', 'success');
}

function showAlert(message, type) {
    const existingAlerts = document.querySelectorAll('.alert');
    existingAlerts.forEach(alert => alert.remove());
    
    const alert = document.createElement('div');
    alert.className = `alert ${type}`;
    alert.textContent = message;
    
    const activeForm = document.querySelector('.auth-form.active');
    if (activeForm) {
        activeForm.insertBefore(alert, activeForm.firstChild);
        
        setTimeout(() => {
            alert.remove();
        }, 5000);
    }
}

// Make functions global for onclick handlers
window.registerForEvent = registerForEvent;
window.answerQuestion = answerQuestion;
window.verifyUser = verifyUser;

function answerQuestion(questionId) {
    // Placeholder for answer functionality
    showAlert('Answer functionality will be implemented next!', 'info');
}
