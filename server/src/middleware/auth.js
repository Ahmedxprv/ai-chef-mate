const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const User = require('../models/User');

const signToken = (user) => jwt.sign({ sub: String(user._id), v: user.tokenVersion || 0 }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

async function protect(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(ApiError.unauthorized());
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    return next(ApiError.unauthorized('Session expired or invalid. Please sign in again.'));
  }
  const user = await User.findById(payload.sub);
  if (!user || (user.tokenVersion || 0) !== (payload.v || 0)) return next(ApiError.unauthorized('Session is no longer valid'));
  req.user = user;
  next();
}

module.exports = { protect, signToken };
