const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const bool = (v, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));
const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 5000),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/ai-chef-mate',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // Trailing slashes are dropped: browsers send the Origin header without one.
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:5173').trim().replace(/\/+$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS || process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean),

  ai: {
    provider: (process.env.AI_PROVIDER || 'anthropic').toLowerCase(), // anthropic | gemini | none
    model: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
    gemini: {
      apiKey: process.env.GEMINI_API_KEY || '',
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      // Tried in order when the main model is overloaded (503), missing (404) or times out.
      fallbackModels: (process.env.GEMINI_FALLBACK_MODELS ?? 'gemini-flash-lite-latest,gemini-3.1-flash-lite,gemini-3.5-flash,gemini-flash-latest').split(',').map((s) => s.trim()).filter(Boolean),
    },
    enableFallbacks: bool(process.env.AI_ENABLE_FALLBACKS, true),
    timeoutMs: num(process.env.AI_TIMEOUT_MS, 60000),
  },
  vision: {
    provider: (process.env.VISION_PROVIDER || 'ai').toLowerCase(), // ai (= the AI_PROVIDER model) | none
    maxFileMb: num(process.env.UPLOAD_MAX_MB, 5),
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    folder: process.env.CLOUDINARY_FOLDER || 'ai-chef-mate',
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: num(process.env.SMTP_PORT, 587),
    secure: bool(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'AI Chef Mate <no-reply@aichefmate.local>',
  },
  prices: {
    baseCurrency: process.env.PRICE_BASE_CURRENCY || 'USD',
  },
  expiryScanIntervalMinutes: num(process.env.EXPIRY_SCAN_INTERVAL_MINUTES, 60),
};

env.isProd = env.nodeEnv === 'production';
env.isTest = env.nodeEnv === 'test';

if (!env.jwtSecret) {
  if (env.isProd) throw new Error('JWT_SECRET must be set in production');
  env.jwtSecret = 'dev-only-insecure-secret-change-me';
  if (!env.isTest) console.warn('[env] JWT_SECRET not set - using an insecure development secret.');
}

module.exports = env;
