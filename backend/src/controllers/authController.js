const { asyncHandler } = require('../middleware/errorHandler');
const {
  CSRF_COOKIE,
  generateToken,
  setAuthCookies,
  clearAuthCookies,
} = require('../middleware/auth');
const authService = require('../services/authService');

const register = asyncHandler(async (req, res) => {
  const user = await authService.registerUser(req.body || {});
  res.status(201).json({
    message: 'Account created successfully!',
    user,
  });
});

const login = asyncHandler(async (req, res) => {
  const { user, rememberMe } = await authService.authenticateUser(req.body || {});
  const expiresIn = rememberMe ? '30d' : '1d';
  const maxAgeMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const token = generateToken(user, expiresIn);
  const csrfToken = setAuthCookies(res, token, maxAgeMs);

  res.json({
    message: 'Login successful',
    user,
    csrfToken,
    expiresIn,
  });
});

const logout = asyncHandler(async (req, res) => {
  clearAuthCookies(res);
  res.json({ message: 'Logged out successfully' });
});

const getProfile = asyncHandler(async (req, res) => {
  const profile = await authService.getUserProfile(req.user.id);
  const csrfToken = req.cookies ? req.cookies[CSRF_COOKIE] : null;
  if (csrfToken) {
    profile.csrfToken = csrfToken;
  }
  res.json(profile);
});

const updateProfile = asyncHandler(async (req, res) => {
  const user = await authService.updateUserProfile(req.user.id, req.body || {});
  res.json({
    message: 'Profile updated',
    user,
  });
});

module.exports = {
  register,
  login,
  logout,
  getProfile,
  updateProfile,
};
