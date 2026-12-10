const crypto = require('crypto');
const User = require('../models/User');
const UserPreference = require('../models/UserPreference');
const Activity = require('../models/Activity');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/response');
const { signToken } = require('../middleware/auth');
const { sendPasswordReset, isEmailConfigured } = require('../services/emailService');
const env = require('../config/env');

const session = async (user) => ({ token: signToken(user), user, preferences: await UserPreference.forUser(user._id) });

exports.register = async (req, res) => {
  const { name, email, password } = req.body;
  if (await User.exists({ email })) throw ApiError.conflict('An account with this email already exists');
  const user = await User.create({ name, email, password });
  await UserPreference.create({ user: user._id });
  await Activity.log(user._id, 'account', 'Welcome to AI Chef Mate! Your kitchen is ready.');
  created(res, await session(user), 'Account created');
};

exports.login = async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  // Same message for unknown email and wrong password (no account enumeration)
  if (!user || !(await user.comparePassword(password))) throw ApiError.unauthorized('Invalid email or password');
  ok(res, await session(user), { message: 'Signed in' });
};

exports.me = async (req, res) => ok(res, { user: req.user, preferences: await UserPreference.forUser(req.user._id) });

exports.updateProfile = async (req, res) => {
  Object.assign(req.user, req.body);
  await req.user.save();
  ok(res, req.user, { message: 'Profile updated' });
};

exports.changePassword = async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(req.body.currentPassword))) throw ApiError.badRequest('Current password is incorrect');
  user.password = req.body.newPassword;
  user.tokenVersion += 1; // sign out other sessions
  await user.save();
  ok(res, { token: signToken(user) }, { message: 'Password changed' });
};

exports.logoutAll = async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  ok(res, null, { message: 'Signed out of all sessions' });
};

exports.forgotPassword = async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  const response = { message: 'If an account exists for that email, a reset link has been sent.' };
  const data = { emailDelivery: isEmailConfigured() ? 'smtp' : 'dev-console' };
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    user.resetPasswordTokenHash = crypto.createHash('sha256').update(token).digest('hex');
    user.resetPasswordExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    const link = `${env.clientUrl}/reset-password?token=${token}`;
    await sendPasswordReset(user, link);
    // Development fallback: expose the link only when no email service is configured and not in production
    if (!isEmailConfigured() && !env.isProd) data.devResetLink = link;
  }
  ok(res, data, response);
};

exports.resetPassword = async (req, res) => {
  const hash = crypto.createHash('sha256').update(req.body.token).digest('hex');
  const user = await User.findOne({ resetPasswordTokenHash: hash, resetPasswordExpires: { $gt: new Date() } }).select('+resetPasswordTokenHash +resetPasswordExpires');
  if (!user) throw ApiError.badRequest('This reset link is invalid or has expired');
  user.password = req.body.password;
  user.resetPasswordTokenHash = undefined;
  user.resetPasswordExpires = undefined;
  user.tokenVersion += 1;
  await user.save();
  ok(res, await session(user), { message: 'Password reset. You are now signed in.' });
};
