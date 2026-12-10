const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const make = (windowMinutes, limit, message) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: env.isTest ? 10000 : limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, error: { code: 'RATE_LIMITED', message } },
  });

module.exports = {
  apiLimiter: make(15, 1000, 'Too many requests, please slow down.'),
  authLimiter: make(15, 30, 'Too many authentication attempts. Try again in a few minutes.'),
  aiLimiter: make(10, 40, 'AI request limit reached. Please wait a few minutes.'),
  uploadLimiter: make(10, 30, 'Too many uploads. Please wait a few minutes.'),
};
