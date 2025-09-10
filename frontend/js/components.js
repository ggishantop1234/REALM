// js/components.js - UI Components and Modals

// Modal System
function createModal(title, content, actions = []) {
    const modalContainer = document.getElementById('modalContainer');
    
    const modalId = 'modal-' + Date.now();
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = modalId;
    
    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header">
                <h3>${title}</h3>
                <button class="modal-close" onclick="closeModal('${modalId}')">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="modal-body">
                ${content}
            </div>
            <div class="modal-footer">
                ${actions.map(action => `
                    <button class="btn ${action.class || 'btn-secondary'}" onclick="${action.onclick}">
                        ${action.text}
                    </button>
                `).join('')}
            </div>
        </div>
    `;
    
    modalContainer.appendChild(modal);
    
    // Show modal with animation
    setTimeout(() => {
        modal.classList.add('active');
    }, 10);
    
    return modalId;
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('active');
        setTimeout(() => {
            modal.remove();
        }, 300);
    }
}

// Toast Notification System
function showToast(message, type = 'info', duration = 5000) {
    const toastContainer = document.getElementById('toastContainer');
    
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = {
        success: 'fas fa-check-circle',
        error: 'fas fa-exclamation-circle',
        warning: 'fas fa-exclamation-triangle',
        info: 'fas fa-info-circle'
    };
    
    toast.innerHTML = `
        <div class="toast-content">
            <i class="toast-icon ${icons[type] || icons.info}"></i>
            <div class="toast-message">
                <div class="toast-title">${type.charAt(0).toUpperCase() + type.slice(1)}</div>
                <div class="toast-description">${message}</div>
            </div>
            <button class="toast-close" onclick="this.parentElement.parentElement.remove()">
                <i class="fas fa-times"></i>
            </button>
        </div>
    `;
    
    toastContainer.appendChild(toast);
    
    // Auto remove after duration
    setTimeout(() => {
        if (toast.parentElement) {
            toast.remove();
        }
    }, duration);
}

// Loading States
function setLoadingState(element, loading = true) {
    if (loading) {
        element.classList.add('loading');
        element.disabled = true;
    } else {
        element.classList.remove('loading');
        element.disabled = false;
    }
}

// Theme Toggle
function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    
    // Update theme toggle icon
    const themeToggle = document.querySelector('.theme-toggle i');
    if (themeToggle) {
        themeToggle.className = newTheme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
    }
}

// Initialize theme from localStorage
function initializeTheme() {
    const savedTheme = localStorage.getItem('theme') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    
    const themeToggle = document.querySelector('.theme-toggle i');
    if (themeToggle) {
        themeToggle.className = savedTheme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
    }
}

// Sidebar Toggle
function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.querySelector('.sidebar-overlay');
    
    if (window.innerWidth <= 768) {
        // Mobile: slide in/out
        sidebar.classList.toggle('open');
        
        if (!overlay) {
            const sidebarOverlay = document.createElement('div');
            sidebarOverlay.className = 'sidebar-overlay';
            sidebarOverlay.onclick = toggleSidebar;
            document.body.appendChild(sidebarOverlay);
        }
        
        document.querySelector('.sidebar-overlay').classList.toggle('active');
    } else {
        // Desktop: collapse/expand
        sidebar.classList.toggle('collapsed');
    }
}

// User Menu Toggle
function toggleUserMenu() {
    const dropdown = document.getElementById('userDropdown');
    dropdown.classList.toggle('active');
    
    // Close when clicking outside
    document.addEventListener('click', function closeUserMenu(e) {
        if (!e.target.closest('.user-menu')) {
            dropdown.classList.remove('active');
            document.removeEventListener('click', closeUserMenu);
        }
    });
}

// Notification Toggle
function toggleNotifications() {
    const dropdown = document.getElementById('notificationDropdown');
    dropdown.classList.toggle('active');
    
    // Load notifications when opened
    if (dropdown.classList.contains('active')) {
        loadNotifications();
    }
    
    // Close when clicking outside
    document.addEventListener('click', function closeNotifications(e) {
        if (!e.target.closest('.notification-container')) {
            dropdown.classList.remove('active');
            document.removeEventListener('click', closeNotifications);
        }
    });
}

// Load and Display Notifications
async function loadNotifications() {
    try {
        const response = await fetch('/api/notifications', {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (response.ok) {
            const notifications = await response.json();
            displayNotifications(notifications);
            updateNotificationCount(notifications.filter(n => !n.read).length);
        }
    } catch (error) {
        console.error('Failed to load notifications:', error);
    }
}

function displayNotifications(notifications) {
    const dropdown = document.getElementById('notificationDropdown');
    
    if (notifications.length === 0) {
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

    const unreadIds = notifications.filter(n => !n.read).map(n => n.id);
    
    dropdown.innerHTML = `
        <div class="notification-header">
            <h4>Notifications</h4>
            ${unreadIds.length > 0 ? `
                <button class="mark-all-read" onclick="markAllNotificationsRead(['${unreadIds.join("','")}'])">
                    Mark all read
                </button>
            ` : ''}
        </div>
        <div class="notification-list">
            ${notifications.map(notification => `
                <div class="notification-item ${notification.read ? '' : 'unread'}" onclick="markNotificationRead('${notification.id}')">
                    <div class="notification-title">${notification.title}</div>
                    <div class="notification-message">${notification.message}</div>
                    <div class="notification-time">${formatTimeAgo(notification.createdAt)}</div>
                </div>
            `).join('')}
        </div>
    `;
}

function updateNotificationCount(count) {
    const counter = document.getElementById('notificationCount');
    if (count > 0) {
        counter.textContent = count > 99 ? '99+' : count;
        counter.classList.add('active');
    } else {
        counter.classList.remove('active');
    }
}

async function markAllNotificationsRead(notificationIds) {
    try {
        await fetch('/api/notifications/mark-read', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({ notificationIds })
        });
        
        loadNotifications(); // Refresh
    } catch (error) {
        console.error('Failed to mark notifications as read:', error);
    }
}

function markNotificationRead(notificationId) {
    markAllNotificationsRead([notificationId]);
}

// Profile Image Upload
function changeProfileImage() {
    document.getElementById('profileImageInput').click();
}

// Event Filters
function toggleEventFilters() {
    const filters = document.getElementById('eventsFilters');
    filters.style.display = filters.style.display === 'none' ? 'block' : 'none';
}

function applyEventFilters() {
    const typeFilter = document.getElementById('eventTypeFilter').value;
    const dateFrom = document.getElementById('eventDateFrom').value;
    const dateTo = document.getElementById('eventDateTo').value;
    
    // Reload events with filters
    loadEvents({ type: typeFilter, dateFrom, dateTo });
    
    // Hide filters
    document.getElementById('eventsFilters').style.display = 'none';
}

function clearEventFilters() {
    document.getElementById('eventTypeFilter').value = '';
    document.getElementById('eventDateFrom').value = '';
    document.getElementById('eventDateTo').value = '';
    
    // Reload events without filters
    loadEvents();
    
    // Hide filters
    document.getElementById('eventsFilters').style.display = 'none';
}

// Settings Modal
function showSettings() {
    const settingsContent = `
        <div class="settings-form">
            <div class="setting-group">
                <label>Theme Preference</label>
                <select id="themeSelect">
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                    <option value="auto">Auto (System)</option>
                </select>
            </div>
            <div class="setting-group">
                <label>Email Notifications</label>
                <label class="switch">
                    <input type="checkbox" id="emailNotifications" checked>
                    <span class="slider"></span>
                </label>
            </div>
            <div class="setting-group">
                <label>Language</label>
                <select id="languageSelect">
                    <option value="en">English</option>
                    <option value="es">Spanish</option>
                    <option value="fr">French</option>
                </select>
            </div>
        </div>
    `;
    
    createModal('Settings', settingsContent, [
        { text: 'Save', class: 'btn-primary', onclick: 'saveSettings()' },
        { text: 'Cancel', class: 'btn-secondary', onclick: 'closeAllModals()' }
    ]);
}

function saveSettings() {
    // Implementation for saving settings
    showToast('Settings saved successfully!', 'success');
    closeAllModals();
}

function closeAllModals() {
    const modals = document.querySelectorAll('.modal-overlay');
    modals.forEach(modal => modal.remove());
}

// Edit Profile Modal
function editProfile() {
    const profileContent = `
        <div class="edit-profile-form">
            <div class="form-group">
                <label>Full Name</label>
                <input type="text" id="editFullName" value="${currentUser.fullName}">
            </div>
            <div class="form-group">
                <label>Bio</label>
                <textarea id="editBio" rows="3" placeholder="Tell us about yourself...">${currentUser.bio || ''}</textarea>
            </div>
            <div class="form-group">
                <label>Skills</label>
                <input type="text" id="editSkills" placeholder="JavaScript, React, Node.js..." value="${(currentUser.skills || []).join(', ')}">
            </div>
            <div class="form-group">
                <label>LinkedIn URL</label>
                <input type="url" id="editLinkedIn" placeholder="https://linkedin.com/in/yourprofile" value="${currentUser.socialLinks?.linkedin || ''}">
            </div>
            <div class="form-group">
                <label>GitHub URL</label>
                <input type="url" id="editGitHub" placeholder="https://github.com/yourusername" value="${currentUser.socialLinks?.github || ''}">
            </div>
        </div>
    `;
    
    createModal('Edit Profile', profileContent, [
        { text: 'Save Changes', class: 'btn-primary', onclick: 'saveProfile()' },
        { text: 'Cancel', class: 'btn-secondary', onclick: 'closeAllModals()' }
    ]);
}

function saveProfile() {
    // Implementation for saving profile
    showToast('Profile updated successfully!', 'success');
    closeAllModals();
    loadProfile(); // Refresh profile display
}

// Password Toggle
function togglePassword(inputId) {
    const input = document.getElementById(inputId);
    const button = input.nextElementSibling;
    const icon = button.querySelector('i');
    
    if (input.type === 'password') {
        input.type = 'text';
        icon.className = 'fas fa-eye-slash';
    } else {
        input.type = 'password';
        icon.className = 'fas fa-eye';
    }
}

// Initialize components when DOM is loaded
document.addEventListener('DOMContentLoaded', function() {
    initializeTheme();
    
    // Load notifications periodically
    if (authToken) {
        loadNotifications();
        setInterval(loadNotifications, 30000); // Every 30 seconds
    }
});
