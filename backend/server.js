
// At the very top of server.js (first line)
require('dotenv').config();

// Rest of your code...

// ... etc



// backend/server.js - Production Ready
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
const morgan = require('morgan');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';
const NODE_ENV = process.env.NODE_ENV || 'development';

// Security & Performance Middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
            fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
            scriptSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "https:", "blob:"],
            connectSrc: ["'self'"]
        }
    }
}));

app.use(compression());
app.use(morgan('combined'));

// CORS with proper configuration
const allowedProductionOrigins = ['https://yourdomain.com', 'https://www.yourdomain.com'];

const devOriginPattern = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

app.use(cors({
    origin: (origin, callback) => {
        // Allow non-browser clients (curl/postman) and same-origin requests
        if (!origin) {
            return callback(null, true);
        }

        if (NODE_ENV === 'production') {
            if (allowedProductionOrigins.includes(origin)) {
                return callback(null, true);
            }
            return callback(new Error('CORS not allowed for this origin'));
        }

        // In development allow localhost/127.0.0.1 on any port (e.g. 3000, 5500, 5173)
        if (devOriginPattern.test(origin)) {
            return callback(null, true);
        }

        return callback(new Error('CORS not allowed for this origin'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// Rate limiting
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // limit each IP to 5 requests per windowMs
    message: { error: 'Too many authentication attempts, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: { error: 'Too many requests, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

app.use('/api/login', authLimiter);
app.use('/api/register', authLimiter);
app.use('/api', generalLimiter);

// Body parsing with limits
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static files with cache headers
app.use(express.static('../frontend', {
    maxAge: NODE_ENV === 'production' ? '1y' : '0',
    etag: true,
    lastModified: true
}));

// Enhanced Database Class
class Database {
    constructor() {
        this.dbPath = path.join(__dirname, '../database');
        this.backupPath = path.join(__dirname, '../backups');
        this.ensureDirectories();
    }

    ensureDirectories() {
        [this.dbPath, this.backupPath].forEach(dir => {
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
        });
    }

    read(filename) {
        const filepath = path.join(this.dbPath, filename);
        if (!fs.existsSync(filepath)) {
            return [];
        }
        
        try {
            const data = fs.readFileSync(filepath, 'utf8');
            return JSON.parse(data);
        } catch (error) {
            console.error(`Error reading ${filename}:`, error);
            this.restoreFromBackup(filename);
            return [];
        }
    }

    write(filename, data) {
        const filepath = path.join(this.dbPath, filename);
        
        try {
            // Create backup before writing
            if (fs.existsSync(filepath)) {
                this.createBackup(filename);
            }
            
            // Atomic write using temporary file
            const tempFile = filepath + '.tmp';
            fs.writeFileSync(tempFile, JSON.stringify(data, null, 2));
            fs.renameSync(tempFile, filepath);
            
            return true;
        } catch (error) {
            console.error(`Error writing ${filename}:`, error);
            return false;
        }
    }

    createBackup(filename) {
        const sourceFile = path.join(this.dbPath, filename);
        const backupFile = path.join(this.backupPath, `${filename}.${Date.now()}.backup`);
        
        try {
            fs.copyFileSync(sourceFile, backupFile);
            
            // Clean old backups (keep only last 10)
            this.cleanOldBackups(filename);
        } catch (error) {
            console.error(`Error creating backup for ${filename}:`, error);
        }
    }

    cleanOldBackups(filename) {
        try {
            const backups = fs.readdirSync(this.backupPath)
                .filter(file => file.startsWith(filename))
                .map(file => ({
                    name: file,
                    path: path.join(this.backupPath, file),
                    time: fs.statSync(path.join(this.backupPath, file)).mtime
                }))
                .sort((a, b) => b.time - a.time);

            // Remove old backups (keep only 10 most recent)
            backups.slice(10).forEach(backup => {
                fs.unlinkSync(backup.path);
            });
        } catch (error) {
            console.error(`Error cleaning backups for ${filename}:`, error);
        }
    }

    restoreFromBackup(filename) {
        try {
            const backups = fs.readdirSync(this.backupPath)
                .filter(file => file.startsWith(filename))
                .sort()
                .reverse();

            if (backups.length > 0) {
                const latestBackup = path.join(this.backupPath, backups[0]);
                const targetFile = path.join(this.dbPath, filename);
                fs.copyFileSync(latestBackup, targetFile);
                console.log(`Restored ${filename} from backup`);
            }
        } catch (error) {
            console.error(`Error restoring ${filename} from backup:`, error);
        }
    }
}

const db = new Database();

// Enhanced Authentication & Validation
class AuthService {
    static generateToken(user, expiresIn = '1d') {
        return jwt.sign(
            { 
                id: user.id, 
                email: user.email, 
                userType: user.userType,
                iat: Math.floor(Date.now() / 1000)
            },
            JWT_SECRET,
            { expiresIn }
        );
    }

    static verifyToken(token) {
        try {
            return jwt.verify(token, JWT_SECRET);
        } catch (error) {
            if (error.name === 'TokenExpiredError') {
                throw new Error('Token expired');
            } else if (error.name === 'JsonWebTokenError') {
                throw new Error('Invalid token');
            }
            throw error;
        }
    }

    static async hashPassword(password) {
        return await bcrypt.hash(password, 12);
    }

    static async comparePassword(password, hash) {
        return await bcrypt.compare(password, hash);
    }

    static validatePasswordStrength(password) {
        const errors = [];
        
        if (password.length < 8) {
            errors.push('Password must be at least 8 characters long');
        }
        
        if (!/[A-Z]/.test(password)) {
            errors.push('Password must contain at least one uppercase letter');
        }
        
        if (!/[a-z]/.test(password)) {
            errors.push('Password must contain at least one lowercase letter');
        }
        
        if (!/[0-9]/.test(password)) {
            errors.push('Password must contain at least one number');
        }
        
        if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
            errors.push('Password must contain at least one special character');
        }

        return {
            isValid: errors.length === 0,
            errors: errors
        };
    }

    static validateEmail(email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    }
}

// Middleware
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Access token required' });
    }

    try {
        const user = AuthService.verifyToken(token);
        req.user = user;
        next();
    } catch (error) {
        return res.status(403).json({ error: error.message });
    }
};

const requireAdmin = (req, res, next) => {
    if (req.user.userType !== 'admin') {
        return res.status(403).json({ error: 'Admin access required' });
    }
    next();
};

const validateInput = (schema) => {
    return (req, res, next) => {
        const errors = [];
        
        for (const [field, rules] of Object.entries(schema)) {
            const value = req.body[field];
            
            if (rules.required && (!value || (typeof value === 'string' && !value.trim()))) {
                errors.push(`${field} is required`);
                continue;
            }
            
            if (value) {
                if (rules.type === 'email' && !AuthService.validateEmail(value)) {
                    errors.push(`${field} must be a valid email`);
                }
                
                if (rules.minLength && value.length < rules.minLength) {
                    errors.push(`${field} must be at least ${rules.minLength} characters`);
                }
                
                if (rules.maxLength && value.length > rules.maxLength) {
                    errors.push(`${field} must be at most ${rules.maxLength} characters`);
                }
                
                if (rules.pattern && !rules.pattern.test(value)) {
                    errors.push(rules.message || `${field} format is invalid`);
                }
            }
        }
        
        if (errors.length > 0) {
            return res.status(400).json({ error: 'Validation failed', details: errors });
        }
        
        next();
    };
};

// Initialize System
const initializeSystem = () => {
    const users = db.read('users.json');
    const adminExists = users.find(u => u.userType === 'admin');
    
    if (!adminExists) {
        const adminUser = {
            id: 'admin-' + Date.now().toString(),
            fullName: 'System Administrator',
            email: 'admin@realm.com',
            password: '$2a$12$LQv3c1yqBwEHcxk4BzOQhOgVYPnJp4X9Hq3s9Kx2yF8qJ0r3VKPJ6',
            userType: 'admin',
            course: 'System',
            branch: 'Administration',
            year: new Date().getFullYear(),
            enrollmentNumber: 'ADMIN001',
            verified: true,
            profileImage: null,
            bio: 'System Administrator',
            skills: ['Administration', 'Management'],
            socialLinks: {},
            preferences: {
                emailNotifications: true,
                theme: 'light',
                language: 'en'
            },
            loginAttempts: 0,
            lockedUntil: null,
            lastActive: new Date().toISOString(),
            createdAt: new Date().toISOString()
        };
        
        users.push(adminUser);
        db.write('users.json', users);
        console.log('✅ Admin user created: admin@realm.com / Admin123!');
    }

    // Initialize sample data in production
    if (NODE_ENV !== 'production') {
        initializeSampleData();
    }
};

const initializeSampleData = () => {
    // Sample events
    const events = db.read('events.json');
    if (events.length === 0) {
        const sampleEvents = [
            {
                id: 'event-1',
                title: 'Full-Stack Web Development Workshop',
                description: 'Learn modern web development with React, Node.js, and MongoDB. Build real-world applications.',
                date: '2025-09-20',
                time: '14:00',
                type: 'workshop',
                maxParticipants: 50,
                location: 'Virtual',
                tags: ['web-development', 'react', 'nodejs'],
                createdBy: 'admin-' + Date.now(),
                createdByName: 'System Administrator',
                participants: [],
                status: 'active',
                featured: true,
                createdAt: new Date().toISOString()
            },
            {
                id: 'event-2',
                title: 'Career Guidance & Industry Insights',
                description: 'Connect with industry professionals and get insights about career paths in technology.',
                date: '2025-09-25',
                time: '18:00',
                type: 'networking',
                maxParticipants: 100,
                location: 'Virtual',
                tags: ['career', 'networking', 'technology'],
                createdBy: 'admin-' + Date.now(),
                createdByName: 'System Administrator',
                participants: [],
                status: 'active',
                featured: true,
                createdAt: new Date().toISOString()
            }
        ];
        db.write('events.json', sampleEvents);
    }

    // Sample articles
    const articles = db.read('articles.json');
    if (articles.length === 0) {
        const sampleArticles = [
            {
                id: 'article-1',
                title: 'The Complete Guide to Breaking into Tech',
                content: `Breaking into the technology industry can seem daunting, but with the right strategy and preparation, it's absolutely achievable. Here's your comprehensive roadmap to success.

## 1. Choose Your Path

The tech industry offers numerous career paths:
- **Software Development**: Frontend, Backend, Full-stack
- **Data Science**: Analytics, Machine Learning, AI
- **Product Management**: Strategy, User Experience
- **DevOps**: Infrastructure, Cloud, Automation
- **Cybersecurity**: Security analysis, Penetration testing

## 2. Build Your Skills

### Technical Skills
- **Programming Languages**: Start with Python or JavaScript
- **Version Control**: Learn Git and GitHub
- **Databases**: SQL fundamentals
- **Cloud Platforms**: AWS, Google Cloud, or Azure basics

### Soft Skills
- Problem-solving and critical thinking
- Communication and collaboration
- Project management
- Continuous learning mindset

## 3. Create a Portfolio

Build projects that demonstrate your skills:
- Personal website/portfolio
- 3-5 substantial projects
- Open source contributions
- Document your learning journey

## 4. Network Actively

- Join tech communities and forums
- Attend meetups and conferences
- Connect with professionals on LinkedIn
- Find mentors in your desired field

## 5. Apply Strategically

- Tailor your resume for each application
- Practice coding interviews regularly
- Prepare for behavioral questions
- Follow up professionally

Remember, breaking into tech is a marathon, not a sprint. Stay consistent, keep learning, and don't be afraid to start small and work your way up!`,
                tags: ['career', 'technology', 'guide', 'beginners'],
                authorId: 'admin-' + Date.now(),
                authorName: 'System Administrator',
                published: true,
                views: 245,
                likes: 34,
                comments: [],
                featured: true,
                readTime: 8,
                createdAt: new Date().toISOString()
            }
        ];
        db.write('articles.json', sampleArticles);
    }
};

// Enhanced Routes

// Authentication Routes
app.post('/api/register', validateInput({
    fullName: { required: true, minLength: 2, maxLength: 100 },
    email: { required: true, type: 'email', maxLength: 255 },
    password: { required: true, minLength: 8 },
    userType: { required: true, pattern: /^(student|alumni)$/, message: 'userType must be student or alumni' },
    course: { required: true, minLength: 2, maxLength: 100 },
    branch: { required: true, minLength: 2, maxLength: 100 },
    year: { required: true },
    enrollmentNumber: { required: true, minLength: 3, maxLength: 50 }
}), async (req, res) => {
    try {
        const { fullName, email, password, userType, course, branch, year, enrollmentNumber } = req.body;

        // Validate password strength
        const passwordValidation = AuthService.validatePasswordStrength(password);
        if (!passwordValidation.isValid) {
            return res.status(400).json({ 
                error: 'Password does not meet requirements', 
                details: passwordValidation.errors 
            });
        }

        const users = db.read('users.json');
        const existingUser = users.find(u => 
            u.email.toLowerCase() === email.toLowerCase() ||
            u.enrollmentNumber === enrollmentNumber
        );
        
        if (existingUser) {
            return res.status(400).json({ 
                error: existingUser.email.toLowerCase() === email.toLowerCase() 
                    ? 'Email already registered' 
                    : 'Enrollment number already registered'
            });
        }

        const hashedPassword = await AuthService.hashPassword(password);

        const newUser = {
            id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
            fullName: fullName.trim(),
            email: email.toLowerCase().trim(),
            password: hashedPassword,
            userType,
            course: course.trim(),
            branch: branch.trim(),
            year: parseInt(year),
            enrollmentNumber: enrollmentNumber.trim(),
            verified: false,
            profileImage: null,
            bio: '',
            skills: [],
            socialLinks: {},
            preferences: {
                emailNotifications: true,
                theme: 'light',
                language: 'en'
            },
            loginAttempts: 0,
            lockedUntil: null,
            lastActive: new Date().toISOString(),
            createdAt: new Date().toISOString()
        };

        users.push(newUser);
        db.write('users.json', users);

        // Create welcome notification
        const notifications = db.read('notifications.json');
        notifications.push({
            id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
            userId: newUser.id,
            title: 'Welcome to REALM!',
            message: 'Your account has been created successfully. Complete your profile to get the best experience.',
            type: 'success',
            read: false,
            createdAt: new Date().toISOString()
        });
        db.write('notifications.json', notifications);

        const { password: _, ...userWithoutPassword } = newUser;
        res.status(201).json({ 
            message: 'Account created successfully!',
            user: userWithoutPassword 
        });
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.post('/api/login', validateInput({
    email: { required: true, type: 'email' },
    password: { required: true, minLength: 1 }
}), async (req, res) => {
    try {
        const { email, password, rememberMe } = req.body;

        const users = db.read('users.json');
        const userIndex = users.findIndex(u => u.email.toLowerCase() === email.toLowerCase());

        if (userIndex === -1) {
            return res.status(400).json({ error: 'Invalid credentials' });
        }

        const user = users[userIndex];

        // Check if account is locked
        if (user.lockedUntil && new Date() < new Date(user.lockedUntil)) {
            return res.status(423).json({ 
                error: 'Account temporarily locked due to multiple failed login attempts' 
            });
        }

        const validPassword = await AuthService.comparePassword(password, user.password);
        
        if (!validPassword) {
            // Increment login attempts
            user.loginAttempts = (user.loginAttempts || 0) + 1;
            
            // Lock account after 5 failed attempts for 30 minutes
            if (user.loginAttempts >= 5) {
                user.lockedUntil = new Date(Date.now() + 30 * 60 * 1000).toISOString();
            }
            
            users[userIndex] = user;
            db.write('users.json', users);
            
            return res.status(400).json({ error: 'Invalid credentials' });
        }

        // Reset login attempts on successful login
        user.loginAttempts = 0;
        user.lockedUntil = null;
        user.lastActive = new Date().toISOString();
        users[userIndex] = user;
        db.write('users.json', users);

        const tokenExpiry = rememberMe ? '30d' : '1d';
        const token = AuthService.generateToken(user, tokenExpiry);

        const { password: _, loginAttempts, lockedUntil, ...userWithoutPassword } = user;
        
        res.json({ 
            token, 
            user: userWithoutPassword,
            message: 'Login successful',
            expiresIn: tokenExpiry
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Enhanced Dashboard with Analytics
app.get('/api/dashboard/stats', authenticateToken, (req, res) => {
    try {
        const userType = req.user.userType;
        const users = db.read('users.json');
        const events = db.read('events.json');
        const articles = db.read('articles.json');
        const questions = db.read('questions.json');
        const notifications = db.read('notifications.json');
        
        const now = new Date();
        const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        const lastMonth = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        
        if (userType === 'student') {
            const userEvents = events.filter(e => e.participants && e.participants.includes(req.user.id));
            const userQuestions = questions.filter(q => q.askedBy === req.user.id);
            const userNotifications = notifications.filter(n => n.userId === req.user.id && !n.read);
            
            res.json({
                mentorshipSessions: Math.floor(Math.random() * 5) + 2,
                eventsRegistered: userEvents.length,
                articlesRead: Math.floor(Math.random() * 25) + 15,
                questionsAsked: userQuestions.length,
                upcomingEvents: userEvents.filter(e => new Date(e.date) > now).length,
                unreadNotifications: userNotifications.length,
                weeklyActivity: Math.floor(Math.random() * 20) + 10,
                profileViews: Math.floor(Math.random() * 50) + 20
            });
        } else if (userType === 'alumni') {
            const userEvents = events.filter(e => e.createdBy === req.user.id);
            const userArticles = articles.filter(a => a.authorId === req.user.id);
            const userAnswers = questions.reduce((count, q) => 
                count + (q.answers ? q.answers.filter(a => a.answeredBy === req.user.id).length : 0), 0);
            
            res.json({
                studentsHelped: Math.floor(Math.random() * 20) + 10,
                eventsHosted: userEvents.length,
                articlesPublished: userArticles.length,
                questionsAnswered: userAnswers,
                upcomingEvents: userEvents.filter(e => new Date(e.date) > now).length,
                totalViews: userArticles.reduce((sum, a) => sum + (a.views || 0), 0),
                monthlyEngagement: Math.floor(Math.random() * 100) + 50,
                mentorshipRequests: Math.floor(Math.random() * 8) + 3
            });
        } else if (userType === 'admin') {
            const activeUsers = users.filter(u => 
                u.lastActive && new Date(u.lastActive) > lastWeek
            ).length;
            
            const newUsersThisMonth = users.filter(u => 
                new Date(u.createdAt) > lastMonth
            ).length;
            
            res.json({
                totalUsers: users.filter(u => u.userType !== 'admin').length,
                students: users.filter(u => u.userType === 'student').length,
                alumni: users.filter(u => u.userType === 'alumni').length,
                pendingVerifications: users.filter(u => !u.verified && u.userType !== 'admin').length,
                activeEvents: events.filter(e => new Date(e.date) > now).length,
                totalArticles: articles.length,
                totalQuestions: questions.length,
                activeUsers: activeUsers,
                newUsersThisMonth: newUsersThisMonth,
                platformActivity: Math.floor(Math.random() * 15) + 80
            });
        }
    } catch (error) {
        console.error('Dashboard stats error:', error);
        res.status(500).json({ error: 'Failed to load dashboard stats' });
    }
});

// Real-time Activity Feed
app.get('/api/dashboard/activities', authenticateToken, (req, res) => {
    try {
        const activities = [];
        const events = db.read('events.json');
        const articles = db.read('articles.json');
        const questions = db.read('questions.json');
        const users = db.read('users.json');

        // Recent events
        events.slice(-5).forEach(event => {
            activities.push({
                id: `event-${event.id}`,
                type: 'event',
                title: 'New Event Created',
                description: `${event.title} - ${event.type}`,
                time: event.createdAt,
                icon: 'calendar',
                color: 'blue'
            });
        });

        // Recent articles
        articles.slice(-3).forEach(article => {
            activities.push({
                id: `article-${article.id}`,
                type: 'article',
                title: 'Article Published',
                description: article.title,
                time: article.createdAt,
                icon: 'newspaper',
                color: 'green'
            });
        });

        // Recent questions
        questions.slice(-3).forEach(question => {
            activities.push({
                id: `question-${question.id}`,
                type: 'question',
                title: 'Question Asked',
                description: question.title,
                time: question.createdAt,
                icon: 'question-circle',
                color: 'orange'
            });
        });

        // Sort by time and limit to 10 most recent
        activities.sort((a, b) => new Date(b.time) - new Date(a.time));
        
        res.json(activities.slice(0, 10));
    } catch (error) {
        console.error('Activities feed error:', error);
        res.status(500).json({ error: 'Failed to load activities' });
    }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: NODE_ENV,
        version: '2.0.0'
    });
});

// Enhanced Error Handling
app.use((error, req, res, next) => {
    console.error('Error:', {
        message: error.message,
        stack: error.stack,
        url: req.url,
        method: req.method,
        timestamp: new Date().toISOString()
    });
    
    if (NODE_ENV === 'production') {
        res.status(500).json({ error: 'Internal server error' });
    } else {
        res.status(500).json({ 
            error: error.message, 
            stack: error.stack 
        });
    }
});

// 404 Handler
app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM received. Shutting down gracefully...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('SIGINT received. Shutting down gracefully...');
    process.exit(0);
});

// Initialize and start server
initializeSystem();

app.listen(PORT, () => {
    console.log(`🚀 REALM Server v2.0 running on port ${PORT}`);
    console.log(`🌍 Environment: ${NODE_ENV}`);
    console.log(`📧 Admin: admin@realm.com / Admin123!`);
    console.log(`🏥 Health check: http://localhost:${PORT}/api/health`);
});

module.exports = app; // For testing
